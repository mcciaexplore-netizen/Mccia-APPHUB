import "server-only";
import { randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { rowsOf } from "@/lib/recruitment/db";
import { decryptJson, encryptJson } from "./crypto";
import { HrError } from "./dal";
import {
  CATEGORY_LABEL, DOC_SLOTS, ENCRYPTED, PRIVATE_CATEGORIES, ROWS, SECTIONS, STATUS_LABEL, TYPE_LABEL, docTab, maskValue, rupees,
  type Field, type RowKind, type SectionKey, type Values,
} from "./fields";
import { DOC_TYPES, MAX_DOC_BYTES, objectSize, removeObjects, signedDownloadUrl, signedUploadUrl } from "./storage";

/**
 * HR profiles: reading and saving each section, the lists (salary changes, reviews, assets, training, documents) and the audit trail.
 * Fields marked `hub` in fields.ts live on the hub's users row (name, phone, email, designation, department, branch, reporting manager) or
 * on Attendance's att_user_profiles (birthday, joining date, employment type): they are read from and written back there, so the hub,
 * Attendance and HR always agree. No interactive transactions on the production driver: each statement stands on its own.
 */

export type Actor = { id: string; name: string };
type Row = Record<string, unknown>;
const q = async <T = Row>(s: SQL) => rowsOf<T>(await db.execute(s));
const dayStr = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

// ── Lookups (pickers, and names in the audit trail) ───────────────────────────────────────────────────────────────

export type Lookups = { departments: { id: string; name: string }[]; branches: { id: string; name: string }[]; people: { id: string; name: string }[] };

export async function lookups(): Promise<Lookups> {
  const [departments, branches, people] = await Promise.all([
    q<{ id: string; name: string }>(sql`select id, name from departments where kind = 'organisation' and is_active order by sort_order, name`),
    q<{ id: string; name: string }>(sql`select id, name from branches where is_active order by name`),
    q<{ id: string; name: string }>(sql`select id, name from users where is_active and status = 'approved' order by name`),
  ]);
  return { departments, branches, people };
}

/** A value as shown on screen (option labels, names for ids, rupees, Yes / No). */
export function display(f: Field, v: unknown, l: Lookups): string {
  if (v == null || v === "") return "—";
  switch (f.type) {
    case "checkbox":
      return v ? "Yes" : "No";
    case "money":
      return rupees(Number(v));
    case "select":
      return f.options?.find((o) => o.value === String(v))?.label ?? String(v);
    case "person":
      return l.people.find((p) => p.id === v)?.name ?? "Former member";
    case "department":
      return l.departments.find((p) => p.id === v)?.name ?? "—";
    case "branch":
      return l.branches.find((p) => p.id === v)?.name ?? "—";
    default:
      return String(v);
  }
}

// ── The header and the employee list ───────────────────────────────────────────────────────────────────────────

export type Badge = "Active" | "Inactive" | "Intern" | "Consultant";
export type EmployeeHead = {
  id: string; name: string; email: string; phone: string | null; avatarUrl: string | null; designation: string | null; department: string | null; departmentId: string | null;
  branch: string | null; code: string | null; type: string; status: string; joiningDate: string | null; isActive: boolean; badge: Badge;
};

const badgeOf = (r: { isActive: boolean; type: string; status: string }): Badge =>
  !r.isActive || r.status === "exited" || r.status === "inactive" ? "Inactive" : r.type === "intern" ? "Intern" : r.type === "consultant" ? "Consultant" : "Active";

const HEAD_SELECT = sql`
  select u.id, u.name, u.email, u.phone, u.avatar_url as "avatarUrl", u.designation, u.is_active as "isActive", u.home_department_id as "departmentId",
    d.name as department, b.name as branch, p.data->>'employeeCode' as code,
    coalesce(e.employment_type::text, case a.employment_type::text when 'intern' then 'intern' when 'consultant' then 'consultant' else 'employee' end) as type,
    coalesce(e.employment_status::text, case when u.is_active then 'active' else 'inactive' end) as status,
    coalesce(e.joining_date, a.date_of_joining) as "joiningDate"
  from users u
  left join departments d on d.id = u.home_department_id
  left join branches b on b.id = u.branch_id
  left join hr_employee_employment e on e.employee_id = u.id
  left join hr_employee_personal p on p.employee_id = u.id
  left join att_user_profiles a on a.user_id = u.id`;

const toHead = (r: Row): EmployeeHead => {
  const h = { ...(r as unknown as EmployeeHead), joiningDate: dayStr(r.joiningDate) };
  return { ...h, badge: badgeOf(h) };
};

export async function employeeHead(id: string): Promise<EmployeeHead | null> {
  const [r] = await q(sql`${HEAD_SELECT} where u.id = ${id} and u.status = 'approved'`);
  return r ? toHead(r) : null;
}

/** Everyone approved in the hub, for the employee list (filtered on the page). */
export async function employeeList(): Promise<EmployeeHead[]> {
  return (await q(sql`${HEAD_SELECT} where u.status = 'approved' order by u.is_active desc, u.name`)).map(toHead);
}

// ── Sections ──────────────────────────────────────────────────────────────────────────────────────────────

const TABLE: Record<Exclude<SectionKey, "employment" | "performance">, string> = {
  personal: "hr_employee_personal",
  education: "hr_employee_education",
  identity: "hr_employee_identity",
  bank: "hr_employee_bank",
  salary: "hr_employee_salary",
  intern: "hr_intern_details",
  consultant: "hr_consultant_details",
  exit: "hr_exit_details",
};
const PRIVATE_VALUES: readonly SectionKey[] = ["identity", "bank", "salary"];

async function hubFacts(id: string) {
  const [r] = await q<{ name: string; email: string; phone: string | null; designation: string | null; departmentId: string | null; branchId: string | null; managerId: string | null; dob: unknown; doj: unknown; attType: string | null; isActive: boolean }>(sql`
    select u.name, u.email, u.phone, u.designation, u.home_department_id as "departmentId", u.branch_id as "branchId", u.reporting_manager_id as "managerId",
      u.is_active as "isActive", a.date_of_birth as dob, a.date_of_joining as doj, a.employment_type::text as "attType"
    from users u left join att_user_profiles a on a.user_id = u.id where u.id = ${id}`);
  if (!r) throw new HrError("That person is not in the App Hub.");
  return r;
}

/** A section's values. Identity and bank come back masked unless `reveal` (HR Admin only; the caller checks and logs it). */
export async function readSection(id: string, key: SectionKey, reveal = false): Promise<Values> {
  if (key === "performance") {
    const [r] = await q<{ data: Values; rating: number | null }>(sql`select data, rating from hr_performance_reviews where employee_id = ${id} and kind = 'summary'`);
    return { ...(r?.data ?? {}), rating: r?.rating != null ? String(Math.round(Number(r.rating))) : null };
  }
  if (key === "employment") {
    const [hub, [e]] = await Promise.all([hubFacts(id), q<{ type: string; status: string; joiningDate: unknown; endDate: unknown; data: Values }>(sql`
      select employment_type::text as type, employment_status::text as status, joining_date as "joiningDate", end_date as "endDate", data from hr_employee_employment where employee_id = ${id}`)]);
    return {
      ...(e?.data ?? {}),
      employmentType: e?.type ?? (hub.attType === "intern" || hub.attType === "consultant" ? hub.attType : "employee"),
      employmentStatus: e?.status ?? (hub.isActive ? "active" : "inactive"),
      joiningDate: dayStr(e?.joiningDate) ?? dayStr(hub.doj),
      endDate: dayStr(e?.endDate),
      designation: hub.designation,
      departmentId: hub.departmentId,
      branchId: hub.branchId,
      reportingManagerId: hub.managerId,
    };
  }
  const table = TABLE[key];
  if (ENCRYPTED.includes(key)) {
    const [r] = await q<{ enc: string }>(sql`select data_enc as enc from ${sql.raw(table)} where employee_id = ${id}`);
    const values = r ? decryptJson<Values>(r.enc) : {};
    if (reveal) return values;
    return Object.fromEntries(SECTIONS[key].fields.map((f) => [f.key, f.mask ? maskValue(values[f.key]) : (values[f.key] ?? null)]));
  }
  const [r] = await q<{ data: Values }>(sql`select data from ${sql.raw(table)} where employee_id = ${id}`);
  const values: Values = { ...(r?.data ?? {}) };
  if (key === "personal") {
    const hub = await hubFacts(id);
    Object.assign(values, { fullName: hub.name, officialEmail: hub.email, mobile: hub.phone, dateOfBirth: dayStr(hub.dob) });
  }
  return values;
}

/** Whether the person has saved identity or bank details at all (shown without decrypting). */
export async function hasEncrypted(id: string, key: "identity" | "bank"): Promise<boolean> {
  return (await q(sql`select 1 from ${sql.raw(TABLE[key])} where employee_id = ${id}`)).length > 0;
}

/**
 * Saves a section (the values already checked by cleanSection), writing hub fields back to the hub and Attendance, and logs what changed.
 * With `onlyKeys`, only those fields change and every other keeps its saved value (a person editing their own Personal details).
 */
export async function saveSection(id: string, key: SectionKey, input: Values, actor: Actor, onlyKeys?: readonly string[]): Promise<void> {
  const before = await readSection(id, key, true);
  const values: Values = onlyKeys ? { ...before, ...Object.fromEntries(onlyKeys.map((k) => [k, input[k] ?? null])) } : input;
  const fields = SECTIONS[key].fields.filter((f) => !f.readOnly);
  const own = Object.fromEntries(fields.filter((f) => !f.hub).map((f) => [f.key, values[f.key] ?? null]));
  const str = (v: unknown) => (v == null || v === "" ? null : String(v));

  if (key === "personal") {
    if (!str(values.fullName)) throw new HrError("Full name is required.");
    await db.execute(sql`update users set name = ${str(values.fullName)}, phone = ${str(values.mobile)} where id = ${id}`);
    await db.execute(sql`insert into att_user_profiles (user_id, date_of_birth) values (${id}, ${str(values.dateOfBirth)})
      on conflict (user_id) do update set date_of_birth = excluded.date_of_birth, updated_at = now()`);
  }
  if (key === "employment") {
    const managerId = str(values.reportingManagerId);
    if (managerId === id) throw new HrError("Someone cannot report to themselves.");
    await db.execute(sql`update users set designation = ${str(values.designation)}, home_department_id = ${str(values.departmentId)}, branch_id = ${str(values.branchId)},
      reporting_manager_id = ${managerId} where id = ${id}`);
    const attType = values.employmentType === "intern" || values.employmentType === "consultant" ? values.employmentType : "staff";
    await db.execute(sql`insert into att_user_profiles (user_id, employment_type, date_of_joining) values (${id}, ${attType}, ${str(values.joiningDate)})
      on conflict (user_id) do update set employment_type = excluded.employment_type, date_of_joining = excluded.date_of_joining, updated_at = now()`);
    const rest = Object.fromEntries(Object.entries(own).filter(([k]) => !["employmentType", "employmentStatus", "joiningDate", "endDate"].includes(k)));
    await db.execute(sql`insert into hr_employee_employment (employee_id, employment_type, employment_status, joining_date, end_date, data, created_by)
      values (${id}, ${String(values.employmentType)}, ${String(values.employmentStatus)}, ${str(values.joiningDate)}, ${str(values.endDate)}, ${JSON.stringify(rest)}::jsonb, ${actor.id})
      on conflict (employee_id) do update set employment_type = excluded.employment_type, employment_status = excluded.employment_status,
        joining_date = excluded.joining_date, end_date = excluded.end_date, data = excluded.data, updated_at = now()`);
  } else if (key === "performance") {
    const { rating, ...rest } = own;
    await db.execute(sql`insert into hr_performance_reviews (employee_id, kind, rating, data, created_by)
      values (${id}, 'summary', ${rating == null ? null : Number(rating)}, ${JSON.stringify(rest)}::jsonb, ${actor.id})
      on conflict (employee_id) where kind = 'summary' do update set rating = excluded.rating, data = excluded.data, updated_at = now()`);
  } else if (ENCRYPTED.includes(key)) {
    await db.execute(sql`insert into ${sql.raw(TABLE[key as "identity"])} (employee_id, data_enc, created_by) values (${id}, ${encryptJson(own)}, ${actor.id})
      on conflict (employee_id) do update set data_enc = excluded.data_enc, updated_at = now()`);
  } else {
    await db.execute(sql`insert into ${sql.raw(TABLE[key as "personal"])} (employee_id, data, created_by) values (${id}, ${JSON.stringify(own)}::jsonb, ${actor.id})
      on conflict (employee_id) do update set data = excluded.data, updated_at = now()`);
  }

  const l = await lookups();
  const changes: Record<string, { from: string; to: string } | true> = {};
  for (const f of fields) {
    const a = before[f.key] ?? null;
    const b = values[f.key] ?? null;
    if (String(a ?? "") === String(b ?? "")) continue;
    changes[f.label] = PRIVATE_VALUES.includes(key) ? true : { from: display(f, a, l), to: display(f, b, l) };
  }
  if (Object.keys(changes).length) {
    await audit(id, key, "update", `${SECTIONS[key].title} updated (${Object.keys(changes).length} field${Object.keys(changes).length === 1 ? "" : "s"})`, changes, actor);
  }
}

// ── Rows ───────────────────────────────────────────────────────────────────────────────────────────────────

export type RowItem = { id: string; values: Values; createdAt: string };

export async function listRows(id: string, kind: RowKind): Promise<RowItem[]> {
  const at = (r: Row) => new Date(String(r.createdAt)).toISOString();
  if (kind === "salary_history") {
    return (await q(sql`select id, kind::text as kind, effective_date as "effectiveDate", previous_ctc as "previousCtc", new_ctc as "newCtc", remarks, created_at as "createdAt"
      from hr_employee_salary_history where employee_id = ${id} order by effective_date desc, created_at desc`)).map((r) => ({
      id: String(r.id), createdAt: at(r),
      values: { kind: r.kind as string, effectiveDate: dayStr(r.effectiveDate), previousCtc: r.previousCtc == null ? null : Number(r.previousCtc), newCtc: Number(r.newCtc), remarks: (r.remarks as string) || null },
    }));
  }
  if (kind === "asset") {
    return (await q(sql`select id, asset_type as "assetType", name, serial_number as "serialNumber", allocated_on as "allocatedOn", returned_on as "returnedOn", condition,
      status::text as status, notes, created_at as "createdAt" from hr_assets where employee_id = ${id} order by (status = 'allocated') desc, allocated_on desc nulls last, created_at desc`)).map((r) => ({
      id: String(r.id), createdAt: at(r),
      values: { assetType: r.assetType as string, name: r.name as string, serialNumber: (r.serialNumber as string) || null, allocatedOn: dayStr(r.allocatedOn), returnedOn: dayStr(r.returnedOn), condition: (r.condition as string) || null, status: r.status as string, notes: (r.notes as string) || null },
    }));
  }
  if (kind === "training") {
    return (await q(sql`select id, program, training_date as "trainingDate", duration, attendance, status::text as status, certification, feedback, created_at as "createdAt"
      from hr_training where employee_id = ${id} order by training_date desc nulls last, created_at desc`)).map((r) => ({
      id: String(r.id), createdAt: at(r),
      values: { program: r.program as string, trainingDate: dayStr(r.trainingDate), duration: (r.duration as string) || null, attendance: (r.attendance as string) || null, status: r.status as string, certification: (r.certification as string) || null, feedback: (r.feedback as string) || null },
    }));
  }
  return (await q(sql`select id, period, review_date as "reviewDate", rating, data, created_at as "createdAt" from hr_performance_reviews
    where employee_id = ${id} and kind = ${kind} order by review_date desc nulls last, created_at desc`)).map((r) => ({
    id: String(r.id), createdAt: at(r),
    values: { ...((r.data as Values) ?? {}), period: (r.period as string) || null, reviewDate: dayStr(r.reviewDate), rating: r.rating == null ? null : String(Math.round(Number(r.rating))) },
  }));
}

const n = (v: unknown) => (v == null ? null : Number(v));
const s = (v: unknown) => (v == null ? "" : String(v));
const d = (v: unknown) => (v == null ? null : String(v));

/** Adds a row (rowId null) or replaces one. */
export async function saveRow(id: string, kind: RowKind, rowId: string | null, v: Values, actor: Actor): Promise<void> {
  let changed = 0;
  if (kind === "salary_history") {
    changed = rowsOf(await db.execute(rowId
      ? sql`update hr_employee_salary_history set kind = ${s(v.kind)}, effective_date = ${d(v.effectiveDate)}, previous_ctc = ${n(v.previousCtc)}, new_ctc = ${n(v.newCtc)}, remarks = ${s(v.remarks)}, updated_at = now() where id = ${rowId} and employee_id = ${id} returning id`
      : sql`insert into hr_employee_salary_history (employee_id, kind, effective_date, previous_ctc, new_ctc, remarks, created_by) values (${id}, ${s(v.kind)}, ${d(v.effectiveDate)}, ${n(v.previousCtc)}, ${n(v.newCtc)}, ${s(v.remarks)}, ${actor.id}) returning id`)).length;
  } else if (kind === "asset") {
    changed = rowsOf(await db.execute(rowId
      ? sql`update hr_assets set asset_type = ${s(v.assetType)}, name = ${s(v.name)}, serial_number = ${s(v.serialNumber)}, allocated_on = ${d(v.allocatedOn)}, returned_on = ${d(v.returnedOn)}, condition = ${s(v.condition)}, status = ${s(v.status)}, notes = ${s(v.notes)}, updated_at = now() where id = ${rowId} and employee_id = ${id} returning id`
      : sql`insert into hr_assets (employee_id, asset_type, name, serial_number, allocated_on, returned_on, condition, status, notes, created_by) values (${id}, ${s(v.assetType)}, ${s(v.name)}, ${s(v.serialNumber)}, ${d(v.allocatedOn)}, ${d(v.returnedOn)}, ${s(v.condition)}, ${s(v.status)}, ${s(v.notes)}, ${actor.id}) returning id`)).length;
  } else if (kind === "training") {
    changed = rowsOf(await db.execute(rowId
      ? sql`update hr_training set program = ${s(v.program)}, training_date = ${d(v.trainingDate)}, duration = ${s(v.duration)}, attendance = ${s(v.attendance)}, status = ${s(v.status)}, certification = ${s(v.certification)}, feedback = ${s(v.feedback)}, updated_at = now() where id = ${rowId} and employee_id = ${id} returning id`
      : sql`insert into hr_training (employee_id, program, training_date, duration, attendance, status, certification, feedback, created_by) values (${id}, ${s(v.program)}, ${d(v.trainingDate)}, ${s(v.duration)}, ${s(v.attendance)}, ${s(v.status)}, ${s(v.certification)}, ${s(v.feedback)}, ${actor.id}) returning id`)).length;
  } else {
    const { period, reviewDate, rating, ...rest } = v;
    changed = rowsOf(await db.execute(rowId
      ? sql`update hr_performance_reviews set period = ${s(period)}, review_date = ${d(reviewDate)}, rating = ${n(rating)}, data = ${JSON.stringify(rest)}::jsonb, updated_at = now() where id = ${rowId} and employee_id = ${id} and kind = ${kind} returning id`
      : sql`insert into hr_performance_reviews (employee_id, kind, period, review_date, rating, data, created_by) values (${id}, ${kind}, ${s(period)}, ${d(reviewDate)}, ${n(rating)}, ${JSON.stringify(rest)}::jsonb, ${actor.id}) returning id`)).length;
  }
  if (!changed) throw new HrError("That record no longer exists.");
  const what = rowLabel(kind, v);
  await audit(id, ROWS[kind].noun, rowId ? "update" : "add", `${cap(ROWS[kind].noun)} ${rowId ? "updated" : "added"}: ${what}`, kind === "salary_history" ? { [ROWS[kind].noun]: true } : {}, actor);
}

export async function deleteRow(id: string, kind: RowKind, rowId: string, actor: Actor): Promise<void> {
  const table = kind === "salary_history" ? "hr_employee_salary_history" : kind === "asset" ? "hr_assets" : kind === "training" ? "hr_training" : "hr_performance_reviews";
  const gone = rowsOf(await db.execute(sql`delete from ${sql.raw(table)} where id = ${rowId} and employee_id = ${id} ${kind === "review" || kind === "appraisal" || kind === "promotion" ? sql`and kind = ${kind}` : sql``} returning id`));
  if (!gone.length) throw new HrError("That record no longer exists.");
  await audit(id, ROWS[kind].noun, "delete", `${cap(ROWS[kind].noun)} deleted`, {}, actor);
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
function rowLabel(kind: RowKind, v: Values): string {
  switch (kind) {
    case "salary_history": return `${v.kind === "increment" ? "increment" : "revision"} from ${v.effectiveDate}`;
    case "asset": return `${v.assetType} ${v.name}${v.status && v.status !== "allocated" ? ` (${v.status})` : ""}`;
    case "training": return String(v.program);
    case "promotion": return `to ${v.toDesignation}`;
    default: return String(v.period ?? "");
  }
}

// ── Documents ───────────────────────────────────────────────────────────────────────────────────────────────

export type DocItem = { id: string; name: string; fileName: string; category: string; categoryLabel: string; section: string; period: string | null; sizeBytes: number; createdAt: string; uploadedBy: string | null };

export async function listDocuments(id: string, opts: { tab?: string; hidePrivate?: boolean } = {}): Promise<DocItem[]> {
  const rows = await q(sql`select h.id, h.name, h.file_name as "fileName", h.category::text as category, h.section, h.period, h.size_bytes as "sizeBytes", h.created_at as "createdAt", u.name as "uploadedBy"
    from hr_documents h left join users u on u.id = h.created_by where h.employee_id = ${id} order by h.created_at desc`);
  return rows
    .map((r) => ({
      id: String(r.id), name: String(r.name), fileName: String(r.fileName), category: String(r.category), categoryLabel: CATEGORY_LABEL[String(r.category)] ?? "Other",
      section: String(r.section), period: (r.period as string) ?? null, sizeBytes: Number(r.sizeBytes), createdAt: new Date(String(r.createdAt)).toISOString(), uploadedBy: (r.uploadedBy as string) ?? null,
    }))
    .filter((x) => !opts.tab || docTab(x.section) === opts.tab)
    .filter((x) => !opts.hidePrivate || !PRIVATE_CATEGORIES.includes(x.category));
}

const extOf = (fileName: string) => (fileName.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1] ?? "");
const safeName = (fileName: string) => fileName.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+/, "").slice(-120) || "file";

const sectionAllowed = (section: string) => section === "documents" || Object.values(DOC_SLOTS).flat().some((x) => x.section === section);

/** Step 1 of an upload: a storage key and a one-time link the browser sends the file to. */
export async function beginUpload(id: string, input: { fileName: string; size: number; section: string }): Promise<{ key: string; uploadUrl: string; contentType: string }> {
  const ext = extOf(input.fileName);
  const contentType = DOC_TYPES[ext];
  if (!contentType) throw new HrError("Choose a PDF, a picture (JPG, PNG, WebP), a Word or an Excel file.");
  if (!(input.size > 0) || input.size > MAX_DOC_BYTES) throw new HrError(`A file can be up to ${MAX_DOC_BYTES / 1024 / 1024} MB.`);
  if (!sectionAllowed(input.section)) throw new HrError("Unknown document slot.");
  const key = `${id}/${randomUUID()}/${safeName(input.fileName)}`;
  return { key, uploadUrl: await signedUploadUrl(key), contentType };
}

/** Step 2: the file is in storage; record it. */
export async function addDocument(id: string, input: { key: string; name: string; category: string; section: string; period: string | null }, actor: Actor): Promise<void> {
  if (!input.key.startsWith(`${id}/`) || input.key.includes("..")) throw new HrError("That upload does not belong to this person.");
  if (!sectionAllowed(input.section)) throw new HrError("Unknown document slot.");
  if (!CATEGORY_LABEL[input.category]) throw new HrError("Choose a category.");
  const size = await objectSize(input.key);
  if (size == null) throw new HrError("The file did not arrive in storage. Please upload it again.");
  if (size > MAX_DOC_BYTES) {
    await removeObjects([input.key]);
    throw new HrError("That file is too large.");
  }
  const fileName = input.key.slice(input.key.lastIndexOf("/") + 1);
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 200) || fileName;
  await db.execute(sql`insert into hr_documents (employee_id, category, section, name, file_name, mime_type, size_bytes, storage_key, period, created_by)
    values (${id}, ${input.category}, ${input.section}, ${name}, ${fileName}, ${DOC_TYPES[extOf(fileName)] ?? "application/octet-stream"}, ${size}, ${input.key}, ${input.period}, ${actor.id})
    on conflict (storage_key) do nothing`);
  await audit(id, "documents", "add", `Document added: ${name}${input.period ? ` (${input.period})` : ""} · ${CATEGORY_LABEL[input.category]}`, {}, actor);
}

export async function documentById(id: string, docId: string): Promise<{ storageKey: string; fileName: string; name: string; category: string; section: string } | null> {
  const [r] = await q<{ storageKey: string; fileName: string; name: string; category: string; section: string }>(sql`
    select storage_key as "storageKey", file_name as "fileName", name, category::text as category, section from hr_documents where id = ${docId} and employee_id = ${id}`);
  return r ?? null;
}

export async function documentLink(id: string, docId: string, inline: boolean): Promise<string> {
  const doc = await documentById(id, docId);
  if (!doc) throw new HrError("That document no longer exists.");
  return signedDownloadUrl(doc.storageKey, doc.fileName, inline);
}

export async function deleteDocument(id: string, docId: string, actor: Actor): Promise<void> {
  const [r] = await q<{ storageKey: string; name: string }>(sql`delete from hr_documents where id = ${docId} and employee_id = ${id} returning storage_key as "storageKey", name`);
  if (!r) throw new HrError("That document no longer exists.");
  await removeObjects([r.storageKey]);
  await audit(id, "documents", "delete", `Document deleted: ${r.name}`, {}, actor);
}

// ── Photo ─────────────────────────────────────────────────────────────────────────────────────────────────

export async function setPhoto(id: string, url: string | null, actor: Actor): Promise<string | null> {
  const [r] = await q<{ old: string | null }>(sql`update users u set avatar_url = ${url} from (select avatar_url from users where id = ${id}) o where u.id = ${id} returning o.avatar_url as old`);
  await audit(id, "personal", "update", url ? "Profile photo changed" : "Profile photo removed", {}, actor);
  return r?.old ?? null;
}

// ── Audit trail ───────────────────────────────────────────────────────────────────────────────────────────────

export async function audit(id: string, section: string, action: string, summary: string, changes: Record<string, { from: string; to: string } | true>, actor: Actor): Promise<void> {
  await db.execute(sql`insert into hr_audit_trail (employee_id, section, action, summary, changes, created_by, actor_name)
    values (${id}, ${section}, ${action}, ${summary.slice(0, 300)}, ${JSON.stringify(changes)}::jsonb, ${actor.id}, ${actor.name})`);
}

export type AuditItem = { id: string; section: string; action: string; summary: string; changes: Record<string, { from: string; to: string } | true>; actorName: string; createdAt: string };

export async function auditTrail(id: string, limit = 300): Promise<AuditItem[]> {
  return (await q(sql`select id, section, action, summary, changes, actor_name as "actorName", created_at as "createdAt" from hr_audit_trail
    where employee_id = ${id} order by created_at desc limit ${limit}`)).map((r) => ({
    id: String(r.id), section: String(r.section), action: String(r.action), summary: String(r.summary),
    changes: (r.changes as AuditItem["changes"]) ?? {}, actorName: String(r.actorName || "—"), createdAt: new Date(String(r.createdAt)).toISOString(),
  }));
}

export { STATUS_LABEL, TYPE_LABEL };
export const allowedDocSize = MAX_DOC_BYTES;
