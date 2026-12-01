/**
 * The fields of each HR profile section: what the forms show, and what the server accepts (cleanSection). Pure data and functions, so the
 * client forms import it too. A field marked `hub` is stored on the hub's users row or on Attendance's att_user_profiles, not in the hr_
 * table (host-adapter.ts reads and writes it there); `mask` fields show only their last 4 characters until HR presses "Show".
 */

export type FieldType = "text" | "textarea" | "date" | "email" | "tel" | "number" | "money" | "select" | "checkbox" | "person" | "department" | "branch" | "month";
export type Field = {
  key: string;
  label: string;
  type: FieldType;
  options?: readonly { value: string; label: string }[];
  /** Shown as "•••• 1234" until revealed. */
  mask?: boolean;
  /** Read from / written to the hub or Attendance (see the header). */
  hub?: boolean;
  /** Shown, never edited here. */
  readOnly?: boolean;
  /** Spans the form's full width. */
  wide?: boolean;
  required?: boolean;
  pattern?: { re: RegExp; message: string };
  help?: string;
};

const opts = (...xs: (string | [string, string])[]) => xs.map((x) => (Array.isArray(x) ? { value: x[0], label: x[1] } : { value: x, label: x }));

export const EMPLOYMENT_TYPES = opts(["employee", "Employee"], ["intern", "Intern"], ["consultant", "Consultant"], ["contract", "Contract"]);
export const EMPLOYMENT_STATUSES = opts(["active", "Active"], ["probation", "On probation"], ["notice_period", "Notice period"], ["exited", "Exited"], ["inactive", "Inactive"]);
export const TYPE_LABEL: Record<string, string> = Object.fromEntries(EMPLOYMENT_TYPES.map((o) => [o.value, o.label]));
export const STATUS_LABEL: Record<string, string> = Object.fromEntries(EMPLOYMENT_STATUSES.map((o) => [o.value, o.label]));

const PAN = { re: /^[A-Z]{5}[0-9]{4}[A-Z]$/, message: "a PAN is 5 letters, 4 digits and a letter (ABCDE1234F)" };
const AADHAAR = { re: /^[0-9]{12}$/, message: "an Aadhaar number is 12 digits" };
const IFSC = { re: /^[A-Z]{4}0[A-Z0-9]{6}$/, message: "an IFSC is 11 characters (ABCD0123456)" };
const GSTIN = { re: /^[0-9]{2}[A-Z0-9]{13}$/, message: "a GSTIN is 15 characters" };
const UAN = { re: /^[0-9]{12}$/, message: "a UAN is 12 digits" };
const PHONE = { re: /^\+?[0-9 ()-]{7,20}$/, message: "a phone number has 7 to 20 digits" };

export type SectionKey = "personal" | "employment" | "education" | "identity" | "bank" | "salary" | "intern" | "consultant" | "exit" | "performance";

export const SECTIONS: Record<SectionKey, { title: string; fields: Field[] }> = {
  personal: {
    title: "Personal Information",
    fields: [
      { key: "fullName", label: "Full name", type: "text", hub: true, required: true },
      { key: "employeeCode", label: "Employee ID", type: "text", help: "MCCIA's employee number" },
      { key: "dateOfBirth", label: "Date of birth", type: "date", hub: true },
      { key: "gender", label: "Gender", type: "select", options: opts("Female", "Male", "Other", "Prefer not to say") },
      { key: "personalEmail", label: "Personal email", type: "email" },
      { key: "officialEmail", label: "Official email", type: "email", hub: true, readOnly: true, help: "The App Hub sign-in email (changed in Administrator → Users)" },
      { key: "mobile", label: "Mobile number", type: "tel", hub: true, pattern: PHONE },
      { key: "alternateContact", label: "Alternate contact", type: "tel", pattern: PHONE },
      { key: "currentAddress", label: "Current address", type: "textarea", wide: true },
      { key: "permanentAddress", label: "Permanent address", type: "textarea", wide: true },
      { key: "emergencyName", label: "Emergency contact name", type: "text" },
      { key: "emergencyNumber", label: "Emergency contact number", type: "tel", pattern: PHONE },
      { key: "emergencyRelation", label: "Relationship", type: "text" },
      { key: "bloodGroup", label: "Blood group", type: "select", options: opts("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-") },
    ],
  },
  employment: {
    title: "Employment Information",
    fields: [
      { key: "employmentType", label: "Employment type", type: "select", options: EMPLOYMENT_TYPES, required: true },
      { key: "designation", label: "Designation", type: "text", hub: true },
      { key: "departmentId", label: "Department", type: "department", hub: true },
      { key: "branchId", label: "Branch / office location", type: "branch", hub: true },
      { key: "joiningDate", label: "Joining date", type: "date" },
      { key: "endDate", label: "Employment end date", type: "date" },
      { key: "employmentStatus", label: "Employment status", type: "select", options: EMPLOYMENT_STATUSES, required: true },
      { key: "reportingManagerId", label: "Reporting manager", type: "person", hub: true },
      { key: "departmentHeadId", label: "Department head", type: "person" },
      { key: "workLocation", label: "Work location", type: "select", options: opts("Office", "Remote", "Hybrid") },
      { key: "workingDays", label: "Working days", type: "text", help: "e.g. Monday to Friday, 1st and 3rd Saturday" },
      { key: "workingHours", label: "Working hours", type: "text", help: "e.g. 10:00 to 17:30" },
      { key: "probationPeriod", label: "Probation period", type: "text", help: "e.g. 6 months" },
      { key: "confirmationDate", label: "Confirmation date", type: "date" },
      { key: "noticePeriod", label: "Notice period", type: "text", help: "e.g. 30 days" },
      { key: "jobDescription", label: "Job description", type: "textarea", wide: true },
      { key: "responsibilities", label: "Roles & responsibilities", type: "textarea", wide: true },
      { key: "skills", label: "Skills & expertise", type: "textarea", wide: true },
      { key: "previousExperience", label: "Previous work experience", type: "textarea", wide: true },
    ],
  },
  education: {
    title: "Educational Information",
    fields: [
      { key: "highestQualification", label: "Highest qualification", type: "text" },
      { key: "degree", label: "Degree", type: "text" },
      { key: "specialisation", label: "Specialisation", type: "text" },
      { key: "college", label: "College / university", type: "text" },
      { key: "passingYear", label: "Passing year", type: "number" },
      { key: "certifications", label: "Certifications", type: "textarea", wide: true },
      { key: "professionalQualifications", label: "Professional qualifications", type: "textarea", wide: true },
    ],
  },
  identity: {
    title: "Government & Identity",
    fields: [
      { key: "pan", label: "PAN number", type: "text", mask: true, pattern: PAN },
      { key: "aadhaar", label: "Aadhaar number", type: "text", mask: true, pattern: AADHAAR },
      { key: "uan", label: "UAN number", type: "text", mask: true, pattern: UAN },
      { key: "pfAccount", label: "PF account details", type: "text", mask: true },
      { key: "esic", label: "ESIC number", type: "text", mask: true },
      { key: "passportNumber", label: "Passport number", type: "text", mask: true },
      { key: "passportExpiry", label: "Passport valid until", type: "date" },
      { key: "passportPlace", label: "Passport place of issue", type: "text" },
    ],
  },
  bank: {
    title: "Bank & Financial",
    fields: [
      { key: "holderName", label: "Account holder name", type: "text" },
      { key: "bankName", label: "Bank name", type: "text" },
      { key: "accountNumber", label: "Account number", type: "text", mask: true, pattern: { re: /^[0-9]{6,20}$/, message: "an account number is 6 to 20 digits" } },
      { key: "ifsc", label: "IFSC code", type: "text", pattern: IFSC },
      { key: "branchName", label: "Branch name", type: "text" },
      { key: "accountType", label: "Account type", type: "select", options: opts("Savings", "Current", "Salary") },
    ],
  },
  salary: {
    title: "Salary & Compensation",
    fields: [
      { key: "annualCtc", label: "Annual CTC", type: "money" },
      { key: "monthlyGross", label: "Monthly gross", type: "money" },
      { key: "monthlyNet", label: "Monthly net", type: "money" },
      { key: "basic", label: "Basic", type: "money" },
      { key: "hra", label: "HRA", type: "money" },
      { key: "specialAllowance", label: "Special allowance", type: "money" },
      { key: "otherAllowances", label: "Other allowances", type: "money" },
      { key: "deductions", label: "Deductions", type: "money" },
      { key: "pfContribution", label: "PF contribution", type: "money" },
      { key: "professionalTax", label: "Professional tax", type: "money" },
      { key: "tds", label: "TDS", type: "money" },
      { key: "bonus", label: "Bonus", type: "money" },
      { key: "incentives", label: "Incentives", type: "money" },
      { key: "reimbursements", label: "Reimbursements", type: "money" },
    ],
  },
  intern: {
    title: "Intern Details",
    fields: [
      { key: "college", label: "College", type: "text" },
      { key: "university", label: "University", type: "text" },
      { key: "course", label: "Course", type: "text" },
      { key: "specialisation", label: "Specialisation", type: "text" },
      { key: "academicYear", label: "Academic year", type: "text" },
      { key: "collegeId", label: "College ID", type: "text" },
      { key: "startDate", label: "Start date", type: "date" },
      { key: "endDate", label: "End date", type: "date" },
      { key: "duration", label: "Duration", type: "text", help: "e.g. 3 months" },
      { key: "project", label: "Project", type: "text" },
      { key: "assignedDepartmentId", label: "Assigned department", type: "department" },
      { key: "supervisorId", label: "Supervisor", type: "person" },
      { key: "facultyCoordinator", label: "Faculty coordinator", type: "text" },
      { key: "stipend", label: "Stipend amount (monthly)", type: "money" },
      { key: "weeklyReports", label: "Weekly progress reports", type: "textarea", wide: true },
      { key: "evaluation", label: "Performance evaluation", type: "textarea", wide: true },
      { key: "completionStatus", label: "Completion status", type: "select", options: opts("Ongoing", "Completed", "Discontinued") },
      { key: "certificateIssued", label: "Certificate issued", type: "checkbox" },
    ],
  },
  consultant: {
    title: "Consultant Details",
    fields: [
      { key: "domain", label: "Domain", type: "text" },
      { key: "expertise", label: "Expertise", type: "text" },
      { key: "firm", label: "Company / firm", type: "text" },
      { key: "pan", label: "PAN", type: "text", pattern: PAN },
      { key: "gstin", label: "GSTIN", type: "text", pattern: GSTIN },
      { key: "contractStart", label: "Contract start date", type: "date" },
      { key: "contractEnd", label: "Contract end date", type: "date" },
      { key: "renewalDate", label: "Renewal date", type: "date" },
      { key: "project", label: "Project", type: "text" },
      { key: "fee", label: "Consulting fee", type: "money" },
      { key: "paymentFrequency", label: "Payment frequency", type: "select", options: opts("Monthly", "Quarterly", "Per milestone", "One-time") },
      { key: "scopeOfWork", label: "Scope of work", type: "textarea", wide: true },
      { key: "deliverables", label: "Deliverables", type: "textarea", wide: true },
      { key: "invoiceDetails", label: "Invoice details", type: "textarea", wide: true },
      { key: "paymentHistory", label: "Payment history", type: "textarea", wide: true },
    ],
  },
  exit: {
    title: "Exit & Offboarding",
    fields: [
      { key: "resignationDate", label: "Resignation date", type: "date" },
      { key: "lastWorkingDay", label: "Last working day", type: "date" },
      { key: "noticeServed", label: "Notice period served", type: "text", help: "e.g. 30 of 30 days" },
      { key: "noticeBuyout", label: "Notice period buyout", type: "text" },
      { key: "handoverStatus", label: "Handover status", type: "select", options: opts("Pending", "In progress", "Completed") },
      { key: "assetReturn", label: "Asset return", type: "select", options: opts("Pending", "Completed", "Not applicable") },
      { key: "accountDeactivation", label: "Account deactivation", type: "select", options: opts("Pending", "Done") },
      { key: "exitStatus", label: "Exit status", type: "select", options: opts("In progress", "Completed") },
      { key: "deptClearance", label: "Department clearance", type: "checkbox" },
      { key: "hrClearance", label: "HR clearance", type: "checkbox" },
      { key: "accountsClearance", label: "Accounts clearance", type: "checkbox" },
      { key: "exitReason", label: "Exit reason", type: "textarea", wide: true },
      { key: "exitInterview", label: "Exit interview notes", type: "textarea", wide: true },
      { key: "finalSettlement", label: "Final settlement", type: "textarea", wide: true },
    ],
  },
  performance: {
    title: "Performance",
    fields: [
      { key: "rating", label: "Performance rating", type: "select", options: opts(["5", "5 · Outstanding"], ["4", "4 · Exceeds expectations"], ["3", "3 · Meets expectations"], ["2", "2 · Needs improvement"], ["1", "1 · Unsatisfactory"]) },
      { key: "goals", label: "Goals / KPIs", type: "textarea", wide: true },
      { key: "contributions", label: "Project contributions", type: "textarea", wide: true },
      { key: "managerFeedback", label: "Manager feedback", type: "textarea", wide: true },
      { key: "selfAssessment", label: "Self assessment", type: "textarea", wide: true },
      { key: "strengths", label: "Strengths", type: "textarea", wide: true },
      { key: "improvementAreas", label: "Improvement areas", type: "textarea", wide: true },
      { key: "trainingNeeds", label: "Training requirements", type: "textarea", wide: true },
    ],
  },
};

/** Sections stored encrypted. */
export const ENCRYPTED: readonly SectionKey[] = ["identity", "bank"];

// ── Self view: a person looking at their own profile (without HR rights) ─────────────────────────────────────────

/** The only tabs (and API sections) a person sees on their own profile. */
export const SELF_SECTIONS: readonly string[] = ["personal", "employment", "attendance", "leave"];
/** Personal fields a person may change themselves (not the employee ID, nor the sign-in email). */
export const SELF_PERSONAL_EDIT: readonly string[] = [
  "fullName", "dateOfBirth", "gender", "personalEmail", "mobile", "alternateContact", "currentAddress", "permanentAddress",
  "emergencyName", "emergencyNumber", "emergencyRelation", "bloodGroup",
];
/** Employment fields a person sees of their own (HR fills them in). */
export const SELF_EMPLOYMENT_VIEW: readonly string[] = ["designation", "departmentId", "joiningDate", "employmentType", "workLocation", "workingHours", "reportingManagerId"];

/**
 * How complete a person's own details are: personal details are 60% (fullName, date of birth, gender, personal email, mobile, current
 * and permanent address), the emergency contact 20% more (name, number, relationship), the blood group the last 20%. Each part counts in
 * proportion to the fields filled.
 */
export function profileCompletion(v: Values): { percent: number; missing: string[] } {
  const parts: [string[], number][] = [
    [["fullName", "dateOfBirth", "gender", "personalEmail", "mobile", "currentAddress", "permanentAddress"], 60],
    [["emergencyName", "emergencyNumber", "emergencyRelation"], 20],
    [["bloodGroup"], 20],
  ];
  const filled = (k: string) => v[k] != null && String(v[k]).trim() !== "";
  const missing = parts.flatMap(([keys]) => keys.filter((k) => !filled(k)));
  const percent = Math.round(parts.reduce((a, [keys, w]) => a + (w * keys.filter(filled).length) / keys.length, 0));
  const labels = Object.fromEntries(SECTIONS.personal.fields.map((f) => [f.key, f.label]));
  return { percent, missing: missing.map((k) => labels[k] ?? k) };
}

export type Values = Record<string, string | number | boolean | null>;
export type Clean = { ok: true; values: Values } | { ok: false; error: string };

const MAX = { text: 300, textarea: 5000 } as const;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One value from a form, checked against its field. Empty is null. */
export function cleanValue(f: Field, raw: unknown): { ok: true; value: string | number | boolean | null } | { ok: false; error: string } {
  if (f.type === "checkbox") return { ok: true, value: raw === true || raw === "true" || raw === "on" };
  let s = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!s) return f.required ? { ok: false, error: `${f.label} is required.` } : { ok: true, value: null };
  if (f.type === "textarea") return s.length > MAX.textarea ? { ok: false, error: `${f.label} is too long (${MAX.textarea} characters at most).` } : { ok: true, value: s };
  s = s.replace(/\s+/g, " ");
  if (s.length > MAX.text) return { ok: false, error: `${f.label} is too long.` };
  switch (f.type) {
    case "date":
      return isDate(s) ? { ok: true, value: s } : { ok: false, error: `${f.label}: choose a date.` };
    case "month":
      return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? { ok: true, value: s } : { ok: false, error: `${f.label}: choose a month.` };
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? { ok: true, value: s.toLowerCase() } : { ok: false, error: `${f.label} is not an email address.` };
    case "number": {
      const n = Number(s);
      return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, error: `${f.label} must be a number.` };
    }
    case "money": {
      const n = Number(s.replace(/[₹,\s]/g, ""));
      return Number.isFinite(n) && n >= 0 && n < 1e12 ? { ok: true, value: Math.round(n * 100) / 100 } : { ok: false, error: `${f.label} must be an amount in rupees.` };
    }
    case "select":
      return f.options?.some((o) => o.value === s) ? { ok: true, value: s } : { ok: false, error: `${f.label}: choose one of the options.` };
    case "person":
    case "department":
    case "branch":
      return UUID.test(s) ? { ok: true, value: s } : { ok: false, error: `${f.label}: choose from the list.` };
    default: {
      const v = f.mask || f.pattern === PAN || f.pattern === IFSC || f.pattern === GSTIN ? s.toUpperCase().replace(/\s+/g, "") : s;
      if (f.pattern && !f.pattern.re.test(v)) return { ok: false, error: `${f.label}: ${f.pattern.message}.` };
      return { ok: true, value: v };
    }
  }
}

/** A whole section from a form (only its own, editable fields), or the first problem. */
export function cleanSection(key: SectionKey, input: Record<string, unknown>): Clean {
  const values: Values = {};
  for (const f of SECTIONS[key].fields) {
    if (f.readOnly) continue;
    const r = cleanValue(f, input[f.key]);
    if (!r.ok) return r;
    values[f.key] = r.value;
  }
  return { ok: true, values };
}

/** "•••• 1234": the last 4 characters of a masked value. */
export const maskValue = (v: unknown): string | null => {
  const s = v == null ? "" : String(v);
  if (!s) return null;
  return `•••• ${s.slice(-4)}`;
};

export const rupees = (n: number | null | undefined) => (n == null ? "—" : `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);

// ── Rows: the lists on the Salary, Performance, Assets and Training tabs ─────────────────────────────────────────────

export type RowKind = "salary_history" | "review" | "appraisal" | "promotion" | "asset" | "training";

const RATING = opts(["5", "5 · Outstanding"], ["4", "4 · Exceeds"], ["3", "3 · Meets"], ["2", "2 · Needs improvement"], ["1", "1 · Unsatisfactory"]);
export const ASSET_STATUSES = opts(["allocated", "Allocated"], ["returned", "Returned"], ["lost", "Lost"], ["damaged", "Damaged"]);
export const TRAINING_STATUSES = opts(["planned", "Planned"], ["in_progress", "In progress"], ["completed", "Completed"], ["dropped", "Dropped"]);

/** Which tab each kind of row is on (for access: salary rows are as private as the salary). */
export const ROW_SECTION: Record<RowKind, string> = { salary_history: "salary", review: "performance", appraisal: "performance", promotion: "performance", asset: "assets", training: "training" };

export const ROWS: Record<RowKind, { title: string; noun: string; fields: Field[] }> = {
  salary_history: {
    title: "Salary revisions and increments",
    noun: "salary change",
    fields: [
      { key: "kind", label: "Type", type: "select", options: opts(["revision", "Salary revision"], ["increment", "Increment"]), required: true },
      { key: "effectiveDate", label: "Effective date", type: "date", required: true },
      { key: "previousCtc", label: "Previous annual CTC", type: "money" },
      { key: "newCtc", label: "New annual CTC", type: "money", required: true },
      { key: "remarks", label: "Remarks", type: "textarea", wide: true },
    ],
  },
  review: {
    title: "Performance reviews",
    noun: "review",
    fields: [
      { key: "period", label: "Period", type: "text", required: true, help: "e.g. Apr–Sep 2026" },
      { key: "reviewDate", label: "Review date", type: "date" },
      { key: "rating", label: "Rating", type: "select", options: RATING },
      { key: "reviewer", label: "Reviewer", type: "text" },
      { key: "comments", label: "Comments", type: "textarea", wide: true },
    ],
  },
  appraisal: {
    title: "Appraisal history",
    noun: "appraisal",
    fields: [
      { key: "period", label: "Appraisal cycle", type: "text", required: true, help: "e.g. FY 2025-26" },
      { key: "reviewDate", label: "Date", type: "date" },
      { key: "rating", label: "Rating", type: "select", options: RATING },
      { key: "outcome", label: "Outcome", type: "text", help: "e.g. 10% increment" },
      { key: "comments", label: "Comments", type: "textarea", wide: true },
    ],
  },
  promotion: {
    title: "Promotion history",
    noun: "promotion",
    fields: [
      { key: "reviewDate", label: "Effective date", type: "date", required: true },
      { key: "fromDesignation", label: "From designation", type: "text" },
      { key: "toDesignation", label: "To designation", type: "text", required: true },
      { key: "comments", label: "Comments", type: "textarea", wide: true },
    ],
  },
  asset: {
    title: "Assigned assets",
    noun: "asset",
    fields: [
      { key: "assetType", label: "Asset type", type: "select", options: opts("Laptop", "Desktop", "Mobile phone", "SIM card", "ID card", "Access card", "Vehicle", "Furniture", "Other"), required: true },
      { key: "name", label: "Name / model", type: "text", required: true },
      { key: "serialNumber", label: "Serial number", type: "text" },
      { key: "allocatedOn", label: "Allocation date", type: "date" },
      { key: "returnedOn", label: "Return date", type: "date" },
      { key: "condition", label: "Condition", type: "select", options: opts("New", "Good", "Fair", "Damaged") },
      { key: "status", label: "Return status", type: "select", options: ASSET_STATUSES, required: true },
      { key: "notes", label: "Notes", type: "textarea", wide: true },
    ],
  },
  training: {
    title: "Training & development",
    noun: "training record",
    fields: [
      { key: "program", label: "Program name", type: "text", required: true },
      { key: "trainingDate", label: "Date", type: "date" },
      { key: "duration", label: "Duration", type: "text", help: "e.g. 2 days" },
      { key: "attendance", label: "Attendance", type: "select", options: opts("Attended", "Partially attended", "Absent") },
      { key: "status", label: "Completion status", type: "select", options: TRAINING_STATUSES, required: true },
      { key: "certification", label: "Certification earned", type: "text" },
      { key: "feedback", label: "Feedback", type: "textarea", wide: true },
    ],
  },
};

export function cleanRow(kind: RowKind, input: Record<string, unknown>): Clean {
  const values: Values = {};
  for (const f of ROWS[kind].fields) {
    const r = cleanValue(f, input[f.key]);
    if (!r.ok) return r;
    values[f.key] = r.value;
  }
  return { ok: true, values };
}

// ── Documents ──────────────────────────────────────────────────────────────────────────────────────────────

export const DOC_CATEGORIES = opts(["identity", "Identity"], ["educational", "Educational"], ["employment", "Employment"], ["financial", "Financial"], ["other", "Other"]);
export const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(DOC_CATEGORIES.map((o) => [o.value, o.label]));

/** The fixed upload slots on each tab: the section a file is filed under, its category, and what it is called. */
export type DocSlot = { section: string; category: "identity" | "educational" | "employment" | "financial" | "other"; label: string; monthly?: boolean };
export const DOC_SLOTS: Record<string, DocSlot[]> = {
  education: [{ section: "education", category: "educational", label: "Educational documents" }],
  identity: [
    { section: "identity.address_proof", category: "identity", label: "Address proof" },
    { section: "identity.identity_proof", category: "identity", label: "Identity proof" },
  ],
  bank: [{ section: "bank.cheque", category: "financial", label: "Cancelled cheque" }],
  salary: [{ section: "salary.payslip", category: "financial", label: "Payslips", monthly: true }],
  intern: [{ section: "intern.certificate", category: "employment", label: "Internship certificate" }],
  consultant: [
    { section: "consultant.nda", category: "employment", label: "NDA" },
    { section: "consultant.agreement", category: "employment", label: "Agreement" },
  ],
  exit: [
    { section: "exit.relieving", category: "employment", label: "Relieving letter" },
    { section: "exit.experience", category: "employment", label: "Experience letter" },
  ],
};
/** The tab a document section belongs to ("salary.payslip" → "salary"; the Documents tab's own files → "documents"). */
export const docTab = (section: string) => section.split(".")[0];
/** Categories an employee does not see among their own documents. */
export const PRIVATE_CATEGORIES: readonly string[] = ["identity", "financial"];
