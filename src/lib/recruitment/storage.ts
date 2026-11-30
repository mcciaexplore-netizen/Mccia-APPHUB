import "server-only";

/**
 * Supabase Storage, through its REST API (the same as DesignDesk's): the private bucket recruitment-files holds resumes and offer letters.
 * Nothing in it is public. An applicant's browser uploads the resume straight to it with a signed upload link (so Vercel's 4.5 MB request
 * limit does not apply); recruiters get files back through a 60-second signed link, handed out only after the server has checked who asks.
 *
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   as for DesignDesk
 *   REC_STORAGE_BUCKET                        optional, default recruitment-files
 *
 * Keys: resumes/<candidate id>/resume.<ext>, offers/<offer id>/offer-letter.pdf
 */

export const DOWNLOAD_TTL_SECONDS = 60;
export const MAX_RESUME_BYTES = 10 * 1024 * 1024;

function config(): { base: string; key: string; bucket: string } | null {
  const base = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!base || !key) return null;
  return { base: `${base}/storage/v1`, key, bucket: (process.env.REC_STORAGE_BUCKET ?? "recruitment-files").trim() || "recruitment-files" };
}

export const storageConfigured = () => !!config();
export class StorageError extends Error {}

function need() {
  const c = config();
  if (!c) throw new StorageError("File storage is not set up yet (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY). Ask the Support Admin.");
  return c;
}

const headers = (key: string, extra: Record<string, string> = {}) => ({ authorization: `Bearer ${key}`, apikey: key, ...extra });
const encodePath = (key: string) => key.split("/").map(encodeURIComponent).join("/");

async function call(url: string, init: RequestInit, timeoutMs = 15000): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new StorageError("File storage could not be reached. Please try again.");
  }
}

/** A link the browser PUTs the file's bytes to (with its Content-Type). It works once, for this one object. */
export async function signedUploadUrl(storageKey: string): Promise<string> {
  const c = need();
  const res = await call(`${c.base}/object/upload/sign/${c.bucket}/${encodePath(storageKey)}`, { method: "POST", headers: headers(c.key, { "content-type": "application/json", "x-upsert": "true" }), body: "{}" });
  if (!res.ok) throw new StorageError(`File storage refused the upload (${res.status}). Check that the private bucket "${c.bucket}" exists.`);
  const j = (await res.json()) as { url?: string };
  if (!j.url) throw new StorageError("File storage did not return an upload link.");
  return `${c.base}${j.url.startsWith("/") ? "" : "/"}${j.url}`;
}

/** A link that downloads (or, with `inline`, shows) the object for the next 60 seconds. */
export async function signedDownloadUrl(storageKey: string, fileName: string, inline = false): Promise<string> {
  const c = need();
  const res = await call(`${c.base}/object/sign/${c.bucket}/${encodePath(storageKey)}`, {
    method: "POST",
    headers: headers(c.key, { "content-type": "application/json" }),
    body: JSON.stringify({ expiresIn: DOWNLOAD_TTL_SECONDS }),
  });
  if (!res.ok) throw new StorageError(res.status === 404 || res.status === 400 ? "That file is no longer in storage." : `File storage refused the download (${res.status}).`);
  const j = (await res.json()) as { signedURL?: string; signedUrl?: string };
  const path = j.signedURL ?? j.signedUrl;
  if (!path) throw new StorageError("File storage did not return a download link.");
  const url = new URL(`${c.base}${path.startsWith("/") ? "" : "/"}${path}`);
  if (!inline) url.searchParams.set("download", fileName);
  return url.toString();
}

/** The object's bytes (the server reads a resume for AI screening), or null when it is not there. */
export async function readObject(storageKey: string, maxBytes = MAX_RESUME_BYTES): Promise<Uint8Array | null> {
  const c = need();
  const res = await call(`${c.base}/object/authenticated/${c.bucket}/${encodePath(storageKey)}`, { method: "GET", headers: headers(c.key) }, 30000);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new StorageError(`File storage refused to read the file (${res.status}).`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new StorageError("The file is too large to read.");
  return buf;
}

/** Saves bytes the server made (an offer letter), replacing what was there. */
export async function writeObject(storageKey: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const c = need();
  const res = await call(`${c.base}/object/${c.bucket}/${encodePath(storageKey)}`, {
    method: "POST",
    headers: headers(c.key, { "content-type": contentType, "x-upsert": "true" }),
    body: new Blob([new Uint8Array(bytes)], { type: contentType }),
  }, 30000);
  if (!res.ok) throw new StorageError(`File storage refused to save the file (${res.status}). Check that the private bucket "${c.bucket}" exists.`);
}

/** Whether an object is there (the browser has finished uploading the resume). */
export async function objectExists(storageKey: string): Promise<boolean> {
  const c = need();
  const slash = storageKey.lastIndexOf("/");
  const res = await call(`${c.base}/object/list/${c.bucket}`, {
    method: "POST",
    headers: headers(c.key, { "content-type": "application/json" }),
    body: JSON.stringify({ prefix: storageKey.slice(0, slash), search: storageKey.slice(slash + 1), limit: 5, offset: 0 }),
  });
  if (!res.ok) throw new StorageError(`File storage could not be checked (${res.status}).`);
  return ((await res.json()) as { name: string }[]).some((o) => o.name === storageKey.slice(slash + 1));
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

/** Resume files people may upload, by extension, with the type stored. */
export const RESUME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
export const resumeExt = (fileName: string): string | null => {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return ext in RESUME_TYPES ? ext : null;
};
