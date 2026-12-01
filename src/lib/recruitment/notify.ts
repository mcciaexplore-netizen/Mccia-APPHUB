import "server-only";
import { formatIST } from "@/lib/format";
import { sql } from "drizzle-orm";
import { db, rowsOf } from "./db";
import { hrAdmins, notify, recruitersFor, senderAddress, sendMail, siteUrl } from "./host-adapter";
import { fill, getEmailTemplates, type EmailKey } from "./settings";
import { logActivity } from "./activity";

/**
 * What Recruitment tells people: the hub's bell and email for staff (department managers, HR, interviewers), and the editable templates
 * (Recruitment → Settings → Email Templates) for candidates, who have no account. Every email goes out in MCCIA's layout with a plain-text
 * version, from SMTP_FROM (the Zoho mailbox), and replies go back to it. None of this can fail the action that caused it.
 *
 * Candidates hear when: they apply, are shortlisted, have an interview scheduled, are selected (moved to Hired), are sent an offer, or are
 * rejected. Staff hear of a new application at once by bell, and by email once the AI has screened it (so the email has the score).
 */

type Cand = { id: string; name: string; email: string; jobId: string; departmentId: string };
type Job = { title: string; department: string };

const dateOf = (d: Date) => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const timeOf = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const longDate = (iso: string) => new Date(`${iso}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

/** The candidate's reference, as their emails show it: REC- and the first 8 characters of their id (Candidates' search finds it). */
export const referenceOf = (candidateId: string) => `REC-${candidateId.slice(0, 8).toUpperCase()}`;

/** One candidate email from its template; recorded on the candidate's timeline. */
export async function emailCandidate(c: Cand, key: EmailKey, values: Record<string, string | null | undefined>, button?: { label: string; url: string } | null): Promise<void> {
  try {
    const t = (await getEmailTemplates())[key];
    // {reply_to}: kept for templates saved with it; it is the sending mailbox itself.
    const all = { candidate: c.name, reply_to: senderAddress(), reference: referenceOf(c.id), ...values };
    const subject = fill(t.subject, all);
    const result = await sendMail(c.email, subject, fill(t.body, all), { button });
    await logActivity({ candidateId: c.id, jobId: c.jobId, departmentId: c.departmentId, kind: "email",
      message: result === "sent" ? `Email sent: ${subject}` : `Email not sent (${result === "not_configured" ? "email is not set up" : "sending failed"}): ${subject}` });
  } catch {
    // never fails the action
  }
}

/** A new application: the candidate's "thank you" email, and a bell for the department's managers and HR. The staff email follows the screening. */
export async function applicationReceived(c: Cand, job: Job, appliedAt = new Date()): Promise<void> {
  const recruiters = await recruitersFor(c.departmentId);
  const link = `/recruitment/admin/candidates/${c.id}`;
  await notify(recruiters.map((p) => ({ userId: p.id, title: `New application from ${c.name} for ${job.title}`, body: job.department, link, key: `applied:${c.id}:${p.id}` })));
  await emailCandidate(c, "application_received", { job: job.title, department: job.department, date: dateOf(appliedAt) });
}

/**
 * The staff email about a new application, sent after the AI screening has run (or failed), so it can carry the score: to the
 * department's managers and HR. Never throws.
 */
export async function applicationEmailToStaff(candidateId: string): Promise<void> {
  try {
    const [c] = rowsOf<{ id: string; name: string; email: string; phone: string; department_id: string; job_title: string; department: string; ai_score: number | null; ai_recommendation: string | null; ai_error: string | null }>(await db.execute(sql`
      select c.id, c.name, c.email, c.phone, c.department_id, c.ai_score, c.ai_recommendation, c.ai_error, j.title as job_title, d.name as department
      from rec_candidates c join rec_jobs j on j.id = c.job_id join rec_departments d on d.id = c.department_id where c.id = ${candidateId}`));
    if (!c) return;
    const url = `${siteUrl()}/recruitment/admin/candidates/${c.id}`;
    const score = c.ai_score != null ? `${c.ai_score}/100 (AI recommends: ${c.ai_recommendation ?? "–"})` : c.ai_error ? `not available (${c.ai_error})` : "not screened yet";
    const body = `A new application has arrived for ${c.job_title} (${c.department}).

• Candidate: ${c.name}
• Email: ${c.email}
• Phone: ${c.phone}
• AI score: ${score}
• Reference: ${referenceOf(c.id)}

[[button]]

This email went to the department's managers and the HR team.`;
    const people = await recruitersFor(c.department_id);
    await Promise.all(people.map((p) => sendMail(p.email, `New application — ${c.job_title}`, body, { button: { label: "View in App Hub →", url } })));
  } catch {
    // never fails anything
  }
}

export async function interviewScheduled(
  c: Cand, job: Job,
  iv: { id: string; roundName: string; roundNumber: number; roundTotal: number; scheduledAt: Date; durationMinutes: number; location: string | null; meetingLink: string | null },
  interviewer: { id: string; email: string; name: string },
): Promise<void> {
  const when = `${dateOf(iv.scheduledAt)}, ${timeOf(iv.scheduledAt)}`;
  const title = `Interview scheduled: ${c.name} for ${job.title} on ${when}`;
  const link = `/recruitment/admin/candidates/${c.id}?tab=interviews`;
  await notify([{ userId: interviewer.id, title, body: `${iv.roundName}, ${iv.durationMinutes} min`, link, key: `interview:${iv.id}:${iv.scheduledAt.getTime()}` }]);
  const where = [iv.location, iv.meetingLink].filter(Boolean).join(" · ");
  await sendMail(interviewer.email, title, `${iv.roundName} (round ${iv.roundNumber} of ${iv.roundTotal}) with ${c.name} for ${job.title} (${job.department}).

• When: ${when} (India time), ${iv.durationMinutes} minutes
• Where: ${where}

[[button]]`, { button: { label: "Open the candidate →", url: `${siteUrl()}${link}` } });
  await emailCandidate(c, "interview_scheduled", {
    job: job.title, department: job.department, round: iv.roundName, round_number: String(iv.roundNumber), round_total: String(Math.max(iv.roundTotal, iv.roundNumber)),
    date: dateOf(iv.scheduledAt), time: `${timeOf(iv.scheduledAt)} (India time)`, duration: String(iv.durationMinutes), interviewer: interviewer.name,
    location: iv.location, link: iv.meetingLink,
  });
}

export async function offerSent(c: Cand, job: Job, o: { salary: string; joining: string; expires: string; token: string }): Promise<void> {
  await emailCandidate(c, "offer_sent", { job: job.title, department: job.department, salary: o.salary, joining: longDate(o.joining), expires: longDate(o.expires), link: `${siteUrl()}/offer/${o.token}` },
    { label: "View & Respond to Offer →", url: `${siteUrl()}/offer/${o.token}` });
}

export async function offerAnswered(c: Cand, job: Job, accepted: boolean): Promise<void> {
  const people = [...new Map([...(await recruitersFor(c.departmentId)), ...(await hrAdmins())].map((p) => [p.id, p])).values()];
  const title = accepted ? `${c.name} accepted the offer for ${job.title}` : `${c.name} declined the offer for ${job.title}`;
  await notify(people.map((p) => ({ userId: p.id, title, body: job.department, link: `/recruitment/admin/candidates/${c.id}`, key: `offer:${c.id}:${accepted ? "yes" : "no"}:${p.id}` })));
}

export { formatIST };
