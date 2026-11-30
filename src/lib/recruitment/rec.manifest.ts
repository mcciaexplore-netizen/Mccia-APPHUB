/**
 * What the Recruitment module is, for the host: its sections, who may open each, and their menus. Pure data (no server code), so client
 * components and tests can import it.
 *
 *   /recruitment         every signed-in staff member: open jobs, apply for an internal position, track their own applications
 *   /recruitment/admin   recruiters: jobs, candidates, pipeline, interviews, offers, forms; a department recruiter sees only their
 *                        department(s), a global recruiter sees all. Settings (departments, who recruits, templates) is for global ones.
 *   /apply/<token>       the public application form (no sign-in: the token is the key)
 *   /offer/<token>       a candidate accepts or declines an offer (no sign-in)
 *
 * Recruiters are kept in rec_dept_admins (Recruitment → Settings → Recruiters). The hub's Support Admin, Super Admin and HR Admin are global
 * recruiters without a row.
 */

export const REC_JOB_TYPES = ["full_time", "part_time", "contract", "internship"] as const;
export type RecJobType = (typeof REC_JOB_TYPES)[number];
export const JOB_TYPE_LABEL: Record<RecJobType, string> = { full_time: "Full time", part_time: "Part time", contract: "Contract", internship: "Internship" };

export const REC_JOB_STATUSES = ["draft", "open", "on_hold", "closed"] as const;
export type RecJobStatus = (typeof REC_JOB_STATUSES)[number];
export const JOB_STATUS_LABEL: Record<RecJobStatus, string> = { draft: "Draft", open: "Open", on_hold: "On hold", closed: "Closed" };

export const REC_STAGES = ["new", "screening", "shortlisted", "interview", "offer", "hired", "rejected"] as const;
export type RecStage = (typeof REC_STAGES)[number];
export const STAGE_LABEL: Record<RecStage, string> = {
  new: "New", screening: "Screening", shortlisted: "Shortlisted", interview: "Interview", offer: "Offer", hired: "Hired", rejected: "Rejected",
};
/** How a staff applicant sees their own application: a simpler line of steps. */
export const APPLICANT_STEPS = ["Applied", "Screening", "Interview", "Offer", "Decision"] as const;
export const applicantStep = (s: RecStage): number => ({ new: 0, screening: 1, shortlisted: 1, interview: 2, offer: 3, hired: 4, rejected: 4 })[s];

export const REC_INTERVIEW_STATUSES = ["scheduled", "completed", "cancelled", "no_show"] as const;
export type RecInterviewStatus = (typeof REC_INTERVIEW_STATUSES)[number];
export const INTERVIEW_STATUS_LABEL: Record<RecInterviewStatus, string> = { scheduled: "Scheduled", completed: "Completed", cancelled: "Cancelled", no_show: "No show" };
export const REC_OUTCOMES = ["pass", "fail", "hold"] as const;
export type RecOutcome = (typeof REC_OUTCOMES)[number];

export const REC_OFFER_STATUSES = ["draft", "sent", "accepted", "rejected", "expired"] as const;
export type RecOfferStatus = (typeof REC_OFFER_STATUSES)[number];
export const OFFER_STATUS_LABEL: Record<RecOfferStatus, string> = { draft: "Draft", sent: "Sent", accepted: "Accepted", rejected: "Declined", expired: "Expired" };

export const FIELD_TYPES = ["text", "long_text", "number", "email", "phone", "dropdown", "file", "date", "checkbox"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  text: "Text", long_text: "Long text", number: "Number", email: "Email", phone: "Phone", dropdown: "Dropdown", file: "File", date: "Date", checkbox: "Checkbox",
};

/** AI score colour: green above 70, yellow 40 to 70, red below 40. */
export const scoreTone = (score: number | null | undefined): "green" | "amber" | "red" | "neutral" =>
  score == null ? "neutral" : score > 70 ? "green" : score >= 40 ? "amber" : "red";

/**
 * The one Recruitment sidebar, on every /recruitment page: the Staff group for everyone, the Admin group under it for recruiters (Settings
 * for global admins only). Everything stays under /recruitment.
 */
export type RecNavItem = { label: string; href: string; globalOnly?: boolean };
export const REC_NAV: { staff: RecNavItem[]; admin: RecNavItem[] } = {
  staff: [
    { label: "Open Jobs", href: "/recruitment" },
    { label: "My Applications", href: "/recruitment/my-applications" },
  ],
  admin: [
    { label: "Dashboard", href: "/recruitment/admin" },
    { label: "Jobs", href: "/recruitment/admin/jobs" },
    { label: "Candidates", href: "/recruitment/admin/candidates" },
    { label: "Pipeline", href: "/recruitment/admin/pipeline" },
    { label: "Interviews", href: "/recruitment/admin/interviews" },
    { label: "Offers", href: "/recruitment/admin/offers" },
    { label: "Forms", href: "/recruitment/admin/forms" },
    { label: "Settings", href: "/recruitment/admin/settings", globalOnly: true },
  ],
};
