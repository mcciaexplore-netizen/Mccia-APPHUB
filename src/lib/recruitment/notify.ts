import "server-only";
import { formatIST } from "@/lib/format";
import { hrAdmins, notify, recruitersFor, sendMail, siteUrl } from "./host-adapter";
import { fill, getEmailTemplates, type EmailKey } from "./settings";
import { logActivity } from "./activity";

/**
 * What Recruitment tells people: the hub's bell and email for staff (recruiters, interviewers), and the editable templates (Recruitment
 * → Settings → Email templates) for candidates, who have no account. None of this can fail the action that caused it.
 */

type Cand = { id: string; name: string; email: string; jobId: string; departmentId: string };
type Job = { title: string; department: string };

const dateOf = (d: Date) => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const timeOf = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** One candidate email from its template; recorded on the candidate's timeline. */
export async function emailCandidate(c: Cand, key: EmailKey, values: Record<string, string | null | undefined>): Promise<void> {
  try {
    const t = (await getEmailTemplates())[key];
    const all = { candidate: c.name, ...values };
    const result = await sendMail(c.email, fill(t.subject, all), fill(t.body, all));
    await logActivity({ candidateId: c.id, jobId: c.jobId, departmentId: c.departmentId, kind: "email", message: result === "sent" ? `Email sent: ${fill(t.subject, all)}` : `Email not sent (${result === "not_configured" ? "email is not set up" : "sending failed"}): ${fill(t.subject, all)}` });
  } catch {
    // never fails the action
  }
}

export async function applicationReceived(c: Cand, job: Job): Promise<void> {
  const recruiters = await recruitersFor(c.departmentId);
  const title = `New application for ${job.title} from ${c.name}`;
  const link = `/recruitment/admin/candidates/${c.id}`;
  await notify(recruiters.map((p) => ({ userId: p.id, title, body: job.department, link, key: `applied:${c.id}:${p.id}` })));
  const base = siteUrl();
  await Promise.all(recruiters.map((p) => sendMail(p.email, title, `${title} (${job.department}).\n\nOpen the candidate:\n${base}${link}`)));
  await emailCandidate(c, "application_received", { job: job.title, department: job.department });
}

export async function interviewScheduled(c: Cand, job: Job, iv: { id: string; roundName: string; scheduledAt: Date; durationMinutes: number; location: string | null; meetingLink: string | null }, interviewer: { id: string; email: string; name: string }): Promise<void> {
  const when = `${dateOf(iv.scheduledAt)}, ${timeOf(iv.scheduledAt)}`;
  const title = `Interview scheduled: ${c.name} for ${job.title} on ${when}`;
  const link = `/recruitment/admin/candidates/${c.id}?tab=interviews`;
  await notify([{ userId: interviewer.id, title, body: `${iv.roundName}, ${iv.durationMinutes} min`, link, key: `interview:${iv.id}:${iv.scheduledAt.getTime()}` }]);
  const where = [iv.location, iv.meetingLink].filter(Boolean).join(" · ");
  await sendMail(interviewer.email, title, `${iv.roundName} with ${c.name} for ${job.title} (${job.department}).\nWhen: ${when} (India time), ${iv.durationMinutes} minutes\nWhere: ${where}\n\nThe candidate:\n${siteUrl()}${link}`);
  await emailCandidate(c, "interview_scheduled", { job: job.title, department: job.department, round: iv.roundName, date: dateOf(iv.scheduledAt), time: timeOf(iv.scheduledAt), location: iv.location ?? "Online", link: iv.meetingLink });
}

export async function offerSent(c: Cand, job: Job, o: { salary: string; joining: string; expires: string; token: string }): Promise<void> {
  await emailCandidate(c, "offer_sent", { job: job.title, department: job.department, salary: o.salary, joining: o.joining, expires: o.expires, link: `${siteUrl()}/offer/${o.token}` });
}

export async function offerAnswered(c: Cand, job: Job, accepted: boolean): Promise<void> {
  const people = [...new Map([...(await recruitersFor(c.departmentId)), ...(await hrAdmins())].map((p) => [p.id, p])).values()];
  const title = accepted ? `${c.name} accepted the offer for ${job.title}` : `${c.name} declined the offer for ${job.title}`;
  await notify(people.map((p) => ({ userId: p.id, title, body: job.department, link: `/recruitment/admin/candidates/${c.id}`, key: `offer:${c.id}:${accepted ? "yes" : "no"}:${p.id}` })));
}

export { formatIST };
