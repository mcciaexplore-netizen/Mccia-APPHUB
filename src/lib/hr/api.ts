import "server-only";
import { NextResponse } from "next/server";
import { assertProfile, HrError, HttpError, isUuid, type HrViewer } from "./dal";
import { HrCryptoError } from "./crypto";
import { StorageError } from "./storage";
import { SELF_EMPLOYMENT_VIEW, SELF_PERSONAL_EDIT, cleanRow, cleanSection, docTab, PRIVATE_CATEGORIES, type RowKind, type SectionKey } from "./fields";
import {
  addDocument, audit, beginUpload, deleteDocument, deleteRow, documentById, documentLink, listDocuments, listRows, readSection, saveRow, saveSection, setPhoto,
} from "./profile";
import { adminOverview } from "./insights";
import { AVATAR_TYPE_MESSAGE, avatarSizeProblem, sniffAvatar } from "@/lib/avatar-rules";
import { deleteAvatarByUrl, saveAvatarObject } from "@/lib/avatar-storage";

/**
 * The /api/hr-admin/employees/<id>/<section> routes: GET reads a section (what the person may see), PATCH changes it (HR Admin only).
 * Every route file is one line: `export const { GET, PATCH } = sectionRoute("personal")`. Errors come back as { error } with a status.
 */

type Ctx = { params: Promise<{ id: string }> };
type Handler = (req: Request, ctx: Ctx) => Promise<Response>;

const ok = (data: unknown) => NextResponse.json(data, { headers: { "cache-control": "no-store" } });
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "cache-control": "no-store" } });

function wrap(fn: (req: Request, id: string) => Promise<Response>): Handler {
  return async (req, ctx) => {
    try {
      const { id } = await ctx.params;
      if (!isUuid(id)) return fail(404, "Not found");
      return await fn(req, id);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.message);
      if (e instanceof HrError || e instanceof HrCryptoError || e instanceof StorageError) return fail(400, e.message);
      console.error("[hr-admin] request failed", e);
      return fail(500, "Something went wrong. Please try again.");
    }
  };
}

async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 200_000) throw new HrError("That is too much text to save at once.");
  try {
    const j = JSON.parse(text || "{}");
    return j && typeof j === "object" ? (j as Record<string, unknown>) : {};
  } catch {
    throw new HrError("The request could not be read.");
  }
}

const actorOf = (v: HrViewer) => ({ id: v.id, name: v.name });
const ROW_KINDS: Record<string, readonly RowKind[]> = { salary: ["salary_history"], performance: ["review", "appraisal", "promotion"], assets: ["asset"], training: ["training"] };

/** Add / update / delete a row of this section: { op, kind, rowId?, values? }. */
async function rowOp(section: string, id: string, b: Record<string, unknown>, v: HrViewer): Promise<Response> {
  const kind = String(b.kind ?? ROW_KINDS[section]?.[0]) as RowKind;
  if (!ROW_KINDS[section]?.includes(kind)) throw new HrError("Unknown record type.");
  if (b.op === "delete") {
    if (!isUuid(b.rowId)) throw new HrError("Unknown record.");
    await deleteRow(id, kind, b.rowId, actorOf(v));
    return ok({ ok: true });
  }
  const c = cleanRow(kind, (b.values as Record<string, unknown>) ?? {});
  if (!c.ok) throw new HrError(c.error);
  await saveRow(id, kind, b.op === "update" && isUuid(b.rowId) ? b.rowId : null, c.values, actorOf(v));
  return ok({ ok: true });
}

/** A section kept as a set of fields (and, for Salary and Performance, its lists). */
export function sectionRoute(section: SectionKey): { GET: Handler; PATCH: Handler } {
  return {
    GET: wrap(async (req, id) => {
      const v = await assertProfile(id, section, false);
      const reveal = new URL(req.url).searchParams.get("reveal") === "1";
      if (reveal) {
        if (!v.canReveal) throw new HttpError(403, "Only the HR Admin can see the full numbers.");
        await audit(id, section, "view", `Viewed full ${section === "bank" ? "bank" : "identity"} details`, {}, actorOf(v));
      }
      let values = await readSection(id, section, reveal);
      // Their own Employment: only what the person is shown on the page.
      if (!v.canViewAll && section === "employment") values = Object.fromEntries(Object.entries(values).filter(([k]) => SELF_EMPLOYMENT_VIEW.includes(k)));
      const rows = Object.fromEntries(await Promise.all((ROW_KINDS[section] ?? []).map(async (k) => [k, await listRows(id, k)] as const)));
      return ok({ values, rows });
    }),
    PATCH: wrap(async (req, id) => {
      const v = await assertProfile(id, section, true);
      const b = await body(req);
      if (b.op && b.op !== "save") {
        if (!v.canEdit) throw new HttpError(403, "Only the HR Admin can change HR profiles.");
        return rowOp(section, id, b, v);
      }
      const c = cleanSection(section, (b.values as Record<string, unknown>) ?? {});
      if (!c.ok) throw new HrError(c.error);
      // The person on their own profile: only their own personal fields change; the rest (employee ID...) stays as HR left it.
      await saveSection(id, section, c.values, actorOf(v), v.canEdit ? undefined : SELF_PERSONAL_EDIT);
      return ok({ ok: true });
    }),
  };
}

/** Lists only: Assets and Training. */
export function rowsRoute(section: "assets" | "training"): { GET: Handler; PATCH: Handler } {
  return {
    GET: wrap(async (_req, id) => {
      await assertProfile(id, section, false);
      return ok({ rows: await listRows(id, ROW_KINDS[section][0]) });
    }),
    PATCH: wrap(async (req, id) => {
      const v = await assertProfile(id, section, true);
      return rowOp(section, id, await body(req), v);
    }),
  };
}

/** The profile photo: POST a picture (form field "photo"), DELETE removes it. HR Admin only. */
export const photoRoute: { POST: Handler; DELETE: Handler } = {
  POST: wrap(async (req, id) => {
    const v = await assertProfile(id, "personal", true);
    const form = await req.formData().catch(() => null);
    const file = form?.get("photo");
    if (!(file instanceof File)) throw new HrError("Choose a picture.");
    const tooBig = avatarSizeProblem(file.size);
    if (tooBig) throw new HrError(tooBig);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffAvatar(bytes);
    if (!kind) throw new HrError(AVATAR_TYPE_MESSAGE);
    const url = await saveAvatarObject(id, bytes, kind);
    const old = await setPhoto(id, url, actorOf(v));
    await deleteAvatarByUrl(old);
    return ok({ ok: true, url });
  }),
  DELETE: wrap(async (_req, id) => {
    const v = await assertProfile(id, "personal", true);
    await deleteAvatarByUrl(await setPhoto(id, null, actorOf(v)));
    return ok({ ok: true });
  }),
};

/** Documents: GET lists (?tab=), POST starts an upload, PATCH records an uploaded file ({ op: "add" }) or deletes one ({ op: "delete" }). */
export const documentsRoute: { GET: Handler; POST: Handler; PATCH: Handler } = {
  GET: wrap(async (req, id) => {
    const v = await assertProfile(id, "documents", false);
    const tab = new URL(req.url).searchParams.get("tab") ?? undefined;
    return ok({ documents: await listDocuments(id, { tab, hidePrivate: !v.canViewAll }) });
  }),
  POST: wrap(async (req, id) => {
    await assertProfile(id, "documents", true);
    const b = await body(req);
    return ok(await beginUpload(id, { fileName: String(b.fileName ?? ""), size: Number(b.size), section: String(b.section ?? "documents") }));
  }),
  PATCH: wrap(async (req, id) => {
    const v = await assertProfile(id, "documents", true);
    const b = await body(req);
    if (b.op === "delete") {
      if (!isUuid(b.docId)) throw new HrError("Unknown document.");
      await deleteDocument(id, b.docId, actorOf(v));
      return ok({ ok: true });
    }
    const period = typeof b.period === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.period) ? b.period : null;
    await addDocument(id, { key: String(b.key ?? ""), name: String(b.name ?? ""), category: String(b.category ?? "other"), section: String(b.section ?? "documents"), period }, actorOf(v));
    return ok({ ok: true });
  }),
};

/** One document: GET sends the browser to a 60-second link (?inline=1 to view rather than download). */
export async function documentFile(req: Request, ctx: { params: Promise<{ id: string; docId: string }> }): Promise<Response> {
  try {
    const { id, docId } = await ctx.params;
    if (!isUuid(id) || !isUuid(docId)) return fail(404, "Not found");
    const doc = await documentById(id, docId);
    if (!doc) return fail(404, "That document no longer exists.");
    const v = await assertProfile(id, docTab(doc.section) === "documents" ? "documents" : docTab(doc.section), false);
    if (!v.canViewAll && PRIVATE_CATEGORIES.includes(doc.category)) return fail(403, "You can only see your own profile.");
    return NextResponse.redirect(await documentLink(id, docId, new URL(req.url).searchParams.get("inline") === "1"), { status: 303 });
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    if (e instanceof HrError || e instanceof StorageError) return fail(400, e.message);
    console.error("[hr-admin] document failed", e);
    return fail(500, "Something went wrong. Please try again.");
  }
}

/** HR Administration: GET the tracking and history; PATCH adds a note to the person's HR log ({ note }). */
export const adminLogRoute: { GET: Handler; PATCH: Handler } = {
  GET: wrap(async (_req, id) => {
    await assertProfile(id, "admin-log", false);
    return ok(await adminOverview(id));
  }),
  PATCH: wrap(async (req, id) => {
    const v = await assertProfile(id, "admin-log", true);
    const note = String((await body(req)).note ?? "").trim().replace(/\s+/g, " ");
    if (!note) throw new HrError("Write the note first.");
    await audit(id, "admin-log", "note", note.slice(0, 300), {}, actorOf(v));
    return ok({ ok: true });
  }),
};
