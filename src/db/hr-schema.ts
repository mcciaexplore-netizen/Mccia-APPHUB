import { date, index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./schema";

/**
 * HR employee profiles (/hr-admin/employees/<id>): everything HR keeps about a person beyond the hub and Attendance. Every table is prefixed
 * hr_ and points at the hub's users.id (employee_id). What the hub or Attendance already holds (name, phone, email, photo, designation,
 * department, branch, reporting manager; employment type, joining date and birthday in att_user_profiles) stays there: the HR pages read
 * and write those through src/lib/hr/host-adapter.ts, so nothing is kept twice.
 *
 * One-row-per-person sections keep their fields in a jsonb `data` (the fields are listed in src/lib/hr/fields.ts, and checked there before
 * saving). Identity and bank details are stored encrypted (AES-256-GCM, src/lib/hr/crypto.ts) in `data_enc`; the database never sees them
 * in clear. Lists (salary changes, documents, reviews, assets, training, the audit trail) are rows.
 */

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const employeeId = () => uuid("employee_id").notNull().references(() => users.id, { onDelete: "cascade" });
const createdBy = () => uuid("created_by").references(() => users.id, { onDelete: "set null" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const data = () => jsonb("data").$type<Record<string, unknown>>().notNull().default({});
const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });

export const hrEmploymentTypeEnum = pgEnum("hr_employment_type", ["employee", "intern", "consultant", "contract"]);
export const hrEmploymentStatusEnum = pgEnum("hr_employment_status", ["active", "probation", "notice_period", "exited", "inactive"]);
export const hrDocCategoryEnum = pgEnum("hr_doc_category", ["identity", "educational", "employment", "financial", "other"]);
export const hrReviewKindEnum = pgEnum("hr_review_kind", ["summary", "review", "appraisal", "promotion"]);
export const hrSalaryChangeEnum = pgEnum("hr_salary_change_kind", ["revision", "increment"]);
export const hrAssetStatusEnum = pgEnum("hr_asset_status", ["allocated", "returned", "lost", "damaged"]);
export const hrTrainingStatusEnum = pgEnum("hr_training_status", ["planned", "in_progress", "completed", "dropped"]);

export type HrEmploymentType = (typeof hrEmploymentTypeEnum.enumValues)[number];
export type HrEmploymentStatus = (typeof hrEmploymentStatusEnum.enumValues)[number];
export type HrDocCategory = (typeof hrDocCategoryEnum.enumValues)[number];
export type HrReviewKind = (typeof hrReviewKindEnum.enumValues)[number];

/** One row per person, for the sections kept as a set of fields. */
const section = (name: string) =>
  pgTable(name, { id: id(), employeeId: employeeId(), data: data(), createdBy: createdBy(), createdAt: createdAt(), updatedAt: updatedAt() }, (t) => [
    uniqueIndex(`${name}_employee_uq`).on(t.employeeId),
  ]);

/** Personal details beyond the hub's (name, phone, email and photo stay on users). */
export const hrEmployeePersonal = section("hr_employee_personal");
export const hrEmployeeEducation = section("hr_employee_education");
/** The current salary structure; its changes over time are hr_employee_salary_history. */
export const hrEmployeeSalary = section("hr_employee_salary");
export const hrInternDetails = section("hr_intern_details");
export const hrConsultantDetails = section("hr_consultant_details");
export const hrExitDetails = section("hr_exit_details");

/** Employment: type, status and dates are columns (the employee list filters on them); the rest of the fields are in `data`. */
export const hrEmployeeEmployment = pgTable(
  "hr_employee_employment",
  {
    id: id(),
    employeeId: employeeId(),
    employmentType: hrEmploymentTypeEnum("employment_type").notNull().default("employee"),
    employmentStatus: hrEmploymentStatusEnum("employment_status").notNull().default("active"),
    joiningDate: date("joining_date"),
    endDate: date("end_date"),
    data: data(),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("hr_employee_employment_employee_uq").on(t.employeeId), index("hr_employee_employment_type_idx").on(t.employmentType, t.employmentStatus)],
);

/** Encrypted sections: `data_enc` is "v1:<iv>:<tag>:<ciphertext>" (base64) of the fields' JSON. */
const encrypted = (name: string) =>
  pgTable(name, { id: id(), employeeId: employeeId(), dataEnc: text("data_enc").notNull(), createdBy: createdBy(), createdAt: createdAt(), updatedAt: updatedAt() }, (t) => [
    uniqueIndex(`${name}_employee_uq`).on(t.employeeId),
  ]);

export const hrEmployeeIdentity = encrypted("hr_employee_identity");
export const hrEmployeeBank = encrypted("hr_employee_bank");

/** A salary revision or an increment: from, to, when. */
export const hrEmployeeSalaryHistory = pgTable(
  "hr_employee_salary_history",
  {
    id: id(),
    employeeId: employeeId(),
    kind: hrSalaryChangeEnum("kind").notNull(),
    effectiveDate: date("effective_date").notNull(),
    previousCtc: money("previous_ctc"),
    newCtc: money("new_ctc").notNull(),
    remarks: text("remarks").notNull().default(""),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("hr_salary_history_employee_idx").on(t.employeeId, t.effectiveDate)],
);

/**
 * A file kept for a person, in the private Supabase bucket hr-documents (key: <employee id>/<random>/<file name>). `section` says which tab
 * it was added on ("documents", "education", "identity.address_proof", "salary.payslip", ...); `period` is a payslip's month (YYYY-MM).
 */
export const hrDocuments = pgTable(
  "hr_documents",
  {
    id: id(),
    employeeId: employeeId(),
    category: hrDocCategoryEnum("category").notNull().default("other"),
    section: text("section").notNull().default("documents"),
    name: text("name").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    period: text("period"),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("hr_documents_employee_idx").on(t.employeeId, t.category)],
);

/**
 * Performance: one "summary" row per person (goals, feedback, strengths, rating... in `data`), and rows for each review, appraisal and
 * promotion (period, date, rating, and the rest in `data`).
 */
export const hrPerformanceReviews = pgTable(
  "hr_performance_reviews",
  {
    id: id(),
    employeeId: employeeId(),
    kind: hrReviewKindEnum("kind").notNull(),
    period: text("period").notNull().default(""),
    reviewDate: date("review_date"),
    rating: numeric("rating", { precision: 3, scale: 1, mode: "number" }),
    data: data(),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("hr_performance_employee_idx").on(t.employeeId, t.kind),
    uniqueIndex("hr_performance_one_summary_uq").on(t.employeeId).where(sql`kind = 'summary'`),
  ],
);

export const hrAssets = pgTable(
  "hr_assets",
  {
    id: id(),
    employeeId: employeeId(),
    assetType: text("asset_type").notNull(),
    name: text("name").notNull(),
    serialNumber: text("serial_number").notNull().default(""),
    allocatedOn: date("allocated_on"),
    returnedOn: date("returned_on"),
    condition: text("condition").notNull().default(""),
    status: hrAssetStatusEnum("status").notNull().default("allocated"),
    notes: text("notes").notNull().default(""),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("hr_assets_employee_idx").on(t.employeeId)],
);

export const hrTraining = pgTable(
  "hr_training",
  {
    id: id(),
    employeeId: employeeId(),
    program: text("program").notNull(),
    trainingDate: date("training_date"),
    duration: text("duration").notNull().default(""),
    attendance: text("attendance").notNull().default(""),
    status: hrTrainingStatusEnum("status").notNull().default("planned"),
    certification: text("certification").notNull().default(""),
    feedback: text("feedback").notNull().default(""),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("hr_training_employee_idx").on(t.employeeId)],
);

/**
 * Everything done to a person's HR record, newest first on the HR Administration tab. `changes` holds { field: { from, to } } as shown on
 * screen for ordinary fields; for identity, bank and salary only the names of the fields changed are kept (never the values).
 */
export const hrAuditTrail = pgTable(
  "hr_audit_trail",
  {
    id: id(),
    employeeId: employeeId(),
    section: text("section").notNull(),
    action: text("action").notNull(),
    summary: text("summary").notNull(),
    changes: jsonb("changes").$type<Record<string, { from: string; to: string } | true>>().notNull().default({}),
    createdBy: createdBy(),
    actorName: text("actor_name").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("hr_audit_employee_idx").on(t.employeeId, t.createdAt)],
);
