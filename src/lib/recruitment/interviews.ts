import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { logActivity } from "./activity";
import { db, rowsOf } from "./db";
import { RecError } from "./dal";
import { activePerson, peopleByIds } from "./host-adapter";
import { interviewScheduled } from "./notify";
import type { RecInterviewStatus, RecOutcome, RecStage } from "./rec.manifest";
import { getCandidate } from "./candidates";
import { istLocal } from "./validation";

export type InterviewRow = {
  id: string; candidateId: string; candidateName: string; jobId: string; jobTitle: string; departmentId: string; roundNumber: number; roundName: string;
  scheduledAt: Date; durationMinutes: number; interviewerId: string; interviewerName: string; location: string | null; meetingLink: string | null; notes: string | null;
  status: RecInterviewStatus; feedback: string | null; rating: number | null; outcome: RecOutcome | null; jobRounds: number; candidateStatus: RecStage;
};

const SELECT = sql`select i.*, c.name as candidate_name, c.department_id, c.status as candidate_status, j.title as job_title, j.interview_rounds
  from rec_interviews i join rec_candidates c on c.id = i.candidate_id join rec_jobs j on j.id = i.job_id`;

async function withNames(rows: Record<string, unknown>[]): Promise<InterviewRow[]> {
  const people = await peopleByIds(rows.map((r) => r.interviewer_id as string));
  return rows.map((x) => ({
    id: String(x.id), candidateId: String(x.candidate_id), candidateName: String(x.candidate_name), jobId: String(x.job_id), jobTitle: String(x.job_title),
    departmentId: String(x.department_id), roundNumber: Number(x.round_number), roundName: String(x.round_name), scheduledAt: new Date(x.scheduled_at as string),
    durationMinutes: Number(x.duration_minutes), interviewerId: String(x.interviewer_id), interviewerName: people.get(String(x.interviewer_id))?.name ?? "Former staff",
    location: (x.location as string) ?? null, meetingLink: (x.meeting_link as string) ?? null, notes: (x.notes as string) ?? null, status: x.status as RecInterviewStatus,
    feedback: (x.feedback as string) ?? null, rating: x.rating == null ? null : Number(x.rating), outcome: (x.outcome as RecOutcome) ?? null,
    jobRounds: Number(x.interview_rounds ?? 1), candidateStatus: x.candidate_status as RecStage,
  }));
}

export async function listInterviews(f: { scope: SQL; from?: Date; to?: Date; status?: string; candidateId?: string }): Promise<InterviewRow[]> {
  const c: SQL[] = [f.scope];
  if (f.from) c.push(sql`i.scheduled_at >= ${f.from}`);
  if (f.to) c.push(sql`i.scheduled_at < ${f.to}`);
  if (f.status) c.push(sql`i.status = ${f.status}`);
  if (f.candidateId) c.push(sql`i.candidate_id = ${f.candidateId}`);
  const order = f.candidateId ? sql`i.round_number, i.scheduled_at` : sql`i.scheduled_at`;
  return withNames(rowsOf<Record<string, unknown>>(await db.execute(sql`${SELECT} where ${sql.join(c, sql` and `)} order by ${order} limit 1000`)));
}

export async function getInterview(id: string): Promise<InterviewRow | null> {
  const [x] = await withNames(rowsOf<Record<string, unknown>>(await db.execute(sql`${SELECT} where i.id = ${id}`)));
  return x ?? null;
}

/**
 * Schedules a round: the candidate moves to Interview (if they were earlier in the pipeline), the interviewer gets a bell and an email, and
 * the candidate an email. The time must be in the future.
 */
export async function scheduleInterview(v: { candidateId: string; roundNumber: number; roundName: string; scheduledAt: string; durationMinutes: number; interviewerId: string; location: string | null; meetingLink: string | null; notes: string | null }, actor: { id: string; name: string }): Promise<string> {
  const c = await getCandidate(v.candidateId);
  if (!c) throw new RecError("That candidate no longer exists.");
  if (c.status === "hired" || c.status === "rejected") throw new RecError(`${c.name} is ${c.status}: reopen them before scheduling.`);
  const at = istLocal(v.scheduledAt);
  if (!at || at.getTime() < Date.now() - 5 * 60_000) throw new RecError("Choose a date and time in the future.");
  const interviewer = await activePerson(v.interviewerId);
  if (!interviewer) throw new RecError("Choose an interviewer from the App Hub's people.");
  const [r] = rowsOf<{ id: string }>(await db.execute(sql`
    insert into rec_interviews (candidate_id, job_id, round_number, round_name, scheduled_at, duration_minutes, interviewer_id, location, meeting_link, notes, created_by)
    values (${c.id}, ${c.jobId}, ${v.roundNumber}, ${v.roundName}, ${at}, ${v.durationMinutes}, ${interviewer.id}, ${v.location}, ${v.meetingLink}, ${v.notes}, ${actor.id}) returning id`));
  await db.execute(sql`update rec_candidates set status = 'interview', status_changed_at = now(), updated_at = now() where id = ${c.id} and status in ('new', 'screening', 'shortlisted')`);
  await logActivity({ candidateId: c.id, jobId: c.jobId, departmentId: c.departmentId, actor, kind: "interview", message: `${v.roundName} scheduled with ${interviewer.name}` });
  await interviewScheduled({ id: c.id, name: c.name, email: c.email, jobId: c.jobId, departmentId: c.departmentId }, { title: c.jobTitle, department: c.department },
    { id: r.id, roundName: v.roundName, roundNumber: v.roundNumber, roundTotal: c.interviewRounds, scheduledAt: at, durationMinutes: v.durationMinutes, location: v.location, meetingLink: v.meetingLink }, interviewer);
  return r.id;
}

/** Feedback after the interview. Returns whether this was a pass in the job's last round (the page then offers "Make offer"). */
export async function recordFeedback(id: string, v: { feedback: string; rating: number; outcome: RecOutcome; status: "completed" | "no_show" }, actor: { id: string; name: string }): Promise<{ lastRoundPassed: boolean; candidateId: string }> {
  const iv = await getInterview(id);
  if (!iv) throw new RecError("That interview no longer exists.");
  if (iv.status === "cancelled") throw new RecError("This interview was cancelled.");
  await db.execute(sql`update rec_interviews set feedback = ${v.feedback}, rating = ${v.rating}, outcome = ${v.outcome}, status = ${v.status}, updated_at = now() where id = ${id}`);
  await logActivity({ candidateId: iv.candidateId, jobId: iv.jobId, departmentId: iv.departmentId, actor, kind: "feedback",
    message: v.status === "no_show" ? `${iv.roundName}: no show` : `${iv.roundName}: ${v.outcome} (${v.rating}/5)` });
  return { lastRoundPassed: v.status === "completed" && v.outcome === "pass" && iv.roundNumber >= iv.jobRounds, candidateId: iv.candidateId };
}

export async function cancelInterview(id: string, actor: { id: string; name: string }): Promise<void> {
  const iv = await getInterview(id);
  if (!iv) throw new RecError("That interview no longer exists.");
  await db.execute(sql`update rec_interviews set status = 'cancelled', updated_at = now() where id = ${id} and status = 'scheduled'`);
  await logActivity({ candidateId: iv.candidateId, jobId: iv.jobId, departmentId: iv.departmentId, actor, kind: "interview", message: `${iv.roundName} cancelled` });
}
