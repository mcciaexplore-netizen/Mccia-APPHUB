import "server-only";

/**
 * Supabase Storage for HR documents, through its REST API (as Recruitment and DesignDesk): the PRIVATE bucket hr-documents, created on the
 * first upload if it is not there. Nothing in it is public. The browser uploads straight to it with a one-time signed link (so Vercel's
 * 4.5 MB request limit does not apply); a file is handed back through a 60-second signed link, only after the server has checked who asks.
 *
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   as for the rest of the hub
 *   HR_STORAGE_BUCKET                         optional, default hr-documents
 *
 * Keys: <employee id>/<random>/<file name>
 */

export const MAX_DOC_BYTES = 15 * 1024 * 1024;
export const DOC_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function config(): { base: string; key: string; bucket: string } | null {
  const base = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!base || !key) return null;
  return { base: `${base}/storage/v1`, key, bucket: (process.env.HR_STORAGE_BUCKET ?? "hr-documents").trim() || "hr-documents" };
}

export class StorageError extends Error {}

function need() {
  const c = config();
  if (!c) throw new StorageError("File storage is not set up yet (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY). Ask the Support Admin.");
  return c;
}

const headers = (key: string, extra: Record<string, string> = {}) => ({ authorization: `Bearer ${key}`, apikey: key, ...extra });
const encodePath = (key: string) => key.split("/").map(encodeURIComponent).join("/");

async function call(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch {
    throw new StorageError("File storage could not be reached. Please try again.");
  }
}

/** Creates the private bucket (once per server instance it is checked). */
const g = globalThis as unknown as { __hrBucketReady?: boolean };
async function ensureBucket(c: { base: string; key: string; bucket: string }): Promise<void> {
  if (g.__hrBucketReady) return;
  const res = await call(`${c.base}/bucket`, {
    method: "POST",
    headers: headers(c.key, { "content-type": "application/json" }),
    body: JSON.stringify({ id: c.bucket, name: c.bucket, public: false, file_size_limit: MAX_DOC_BYTES }),
  });
  // 200: made now; 400/409: already there (Supabase answers "Duplicate" with either).
  if (!res.ok && res.status !== 400 && res.status !== 409) throw new StorageError(`File storage could not create the private bucket "${c.bucket}" (${res.status}).`);
  g.__hrBucketReady = true;
}

/** A link the browser PUTs the file's bytes to. It works once, for this one object. */
export async function signedUploadUrl(storageKey: string): Promise<string> {
  const c = need();
  await ensureBucket(c);
  const res = await call(`${c.base}/object/upload/sign/${c.bucket}/${encodePath(storageKey)}`, { method: "POST", headers: headers(c.key, { "content-type": "application/json" }), body: "{}" });
  if (!res.ok) throw new StorageError(`File storage refused the upload (${res.status}).`);
  const j = (await res.json()) as { url?: string };
  if (!j.url) throw new StorageError("File storage did not return an upload link.");
  return `${c.base}${j.url.startsWith("/") ? "" : "/"}${j.url}`;
}

/** A link that downloads (or, with `inline`, shows) the object for the next 60 seconds. */
export async function signedDownloadUrl(storageKey: string, fileName: string, inline: boolean): Promise<string> {
  const c = need();
  const res = await call(`${c.base}/object/sign/${c.bucket}/${encodePath(storageKey)}`, {
    method: "POST",
    headers: headers(c.key, { "content-type": "application/json" }),
    body: JSON.stringify({ expiresIn: 60 }),
  });
  if (!res.ok) throw new StorageError(res.status === 404 || res.status === 400 ? "That file is no longer in storage." : `File storage refused the download (${res.status}).`);
  const j = (await res.json()) as { signedURL?: string; signedUrl?: string };
  const path = j.signedURL ?? j.signedUrl;
  if (!path) throw new StorageError("File storage did not return a download link.");
  const url = new URL(`${c.base}${path.startsWith("/") ? "" : "/"}${path}`);
  if (!inline) url.searchParams.set("download", fileName);
  return url.toString();
}

/** The stored object's size, or null when it is not there (the browser has not finished uploading). */
export async function objectSize(storageKey: string): Promise<number | null> {
  const c = need();
  const slash = storageKey.lastIndexOf("/");
  const res = await call(`${c.base}/object/list/${c.bucket}`, {
    method: "POST",
    headers: headers(c.key, { "content-type": "application/json" }),
    body: JSON.stringify({ prefix: storageKey.slice(0, slash), search: storageKey.slice(slash + 1), limit: 5, offset: 0 }),
  });
  if (!res.ok) throw new StorageError(`File storage could not be checked (${res.status}).`);
  const hit = ((await res.json()) as { name: string; metadata?: { size?: number } }[]).find((o) => o.name === storageKey.slice(slash + 1));
  return hit ? Number(hit.metadata?.size ?? 0) : null;
}

/** Removes objects. Missing ones are fine. Never throws. */
export async function removeObjects(storageKeys: string[]): Promise<void> {
  const c = config();
  if (!c || !storageKeys.length) return;
  try {
    await call(`${c.base}/object/${c.bucket}`, { method: "DELETE", headers: headers(c.key, { "content-type": "application/json" }), body: JSON.stringify({ prefixes: storageKeys }) });
  } catch {
    // a file left behind is only wasted space
  }
}
