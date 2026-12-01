"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { screenCandidate } from "../ai";
import { addNote, getCandidate, setStage } from "../candidates";
import { assertGlobal, assertRecruiter, checkDepartment, inDepartments, RecError, run, type ActionResult, type SessionUser } from "../dal";
import { db, rowsOf } from "../db";
import { addRecruiter, deleteDepartment, removeRecruiter, saveDepartment, setDepartmentActive } from "../departments";
import { deleteForm, getForm, saveForm } from "../forms";
import { activePerson, searchPeople, type Person } from "../host-adapter";
import { cancelInterview, getInterview, recordFeedback, scheduleInterview } from "../interviews";
import { deleteJob, getJob, saveJob, setJobStatus } from "../jobs";
import { createOffer, generateLetter, getOffer, sendOffer, withdrawOffer } from "../offers";
import { REC_JOB_STATUSES, type RecStage } from "../rec.manifest";
import { EMAIL_KEYS, saveEmailTemplates, saveRoundNames, type EmailKey, type EmailTemplate } from "../settings";
import { departmentInput, feedbackInput, formInput, interviewInput, jobInput, offerInput, stageInput, uuid } from "../validation";

/** Everything a recruiter changes. Each action checks who is asking and that the thing is in one of their departments. */

const actorOf = (u: SessionUser) => ({ id: u.id, name: u.name });
const refresh = (...paths: string[]) => { for (const p of ["/recruitment/admin", ...paths]) revalidatePath(p); };

async function candidateFor(u: SessionUser, id: string) {
  const c = await getCandidate(uuid.parse(id));
  if (!c) throw new RecError("That candidate no longer exists.");
  checkDepartment(u, c.departmentId);
  return c;
}

// ---- jobs
export async function saveJobAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const u = await assertRecruiter();
    const v = jobInput.parse(input);
    checkDepartment(u, v.departmentId);
    if (id) checkDepartment(u, (await getJob(uuid.parse(id)))?.departmentId);
    if (v.formId) {
      const f = await getForm(v.formId);
      if (!f) throw new RecError("That form no longer exists.");
      if (f.departmentId) checkDepartment(u, f.departmentId);
    }
    const jobId = await saveJob(id, v, u.id);
    refresh("/recruitment/admin/jobs", "/recruitment");
    return { id: jobId };
  }, id ? "Job saved." : v_status(input));
}
const v_status = (input: unknown) => ((input as { status?: string })?.status === "open" ? "Job published." : "Job saved as a draft.");

export async function setJobStatusAction(id: string, status: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const job = await getJob(uuid.parse(id));
    checkDepartment(u, job?.departmentId);
    await setJobStatus(job!.id, z.enum(REC_JOB_STATUSES).parse(status));
    refresh("/recruitment/admin/jobs", "/recruitment");
  }, "Job updated.");
}

export async function deleteJobAction(id: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const job = await getJob(uuid.parse(id));
    checkDepartment(u, job?.departmentId);
    await deleteJob(job!.id);
    refresh("/recruitment/admin/jobs", "/recruitment");
  }, "Job deleted.");
}

// ---- forms
export async function saveFormAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const u = await assertRecruiter();
    const v = formInput.parse(input);
    if (v.jobId) checkDepartment(u, (await getJob(v.jobId))?.departmentId);
    if (id) {
      const f = await getForm(uuid.parse(id));
      if (!f) throw new RecError("That form no longer exists.");
      if (f.departmentId) checkDepartment(u, f.departmentId);
    }
    const formId = await saveForm(id, v, u.id);
    refresh("/recruitment/admin/forms");
    return { id: formId };
  }, "Form saved.");
}

/** Opens or closes a form at once: closed, its public link says applications are closed. */
export async function setFormActiveAction(id: string, active: boolean): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const f = await getForm(uuid.parse(id));
    if (!f) throw new RecError("That form no longer exists.");
    if (f.departmentId) checkDepartment(u, f.departmentId);
    await db.execute(sql`update rec_forms set is_active = ${!!active}, updated_at = now() where id = ${f.id}`);
    refresh("/recruitment/admin/forms", `/recruitment/admin/forms/${f.id}`);
  }, active ? "Form open: the link is taking applications." : "Form closed: the link now says applications are closed.");
}

export async function deleteFormAction(id: string): Promise<ActionResult<"deleted" | "deactivated">> {
  return run(async () => {
    const u = await assertRecruiter();
    const f = await getForm(uuid.parse(id));
    if (!f) throw new RecError("That form no longer exists.");
    if (f.departmentId) checkDepartment(u, f.departmentId);
    const r = await deleteForm(f.id);
    refresh("/recruitment/admin/forms");
    return r;
  });
}

// ---- candidates
export async function setStageAction(ids: string[], stage: string): Promise<ActionResult<{ moved: number }>> {
  return run(async () => {
    const u = await assertRecruiter();
    const list = z.array(uuid).min(1, "Select at least one candidate.").max(500).parse(ids);
    const s = stageInput.parse(stage) as RecStage;
    const moved = await setStage(list, s, actorOf(u), inDepartments(u, sql`c.department_id`));
    refresh("/recruitment/admin/candidates", "/recruitment/admin/pipeline", ...list.map((i) => `/recruitment/admin/candidates/${i}`));
    return { moved };
  });
}

export async function addNoteAction(id: string, text: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const c = await candidateFor(u, id);
    await addNote(c.id, z.string().trim().min(1, "Write the note.").max(2000).parse(text), actorOf(u));
    refresh(`/recruitment/admin/candidates/${c.id}`);
  }, "Note added.");
}

/** Re-screen: runs the AI screening again (in the background; the page shows the result when it is done). */
export async function rescreenAction(id: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const c = await candidateFor(u, id);
    await db.execute(sql`update rec_candidates set ai_error = null where id = ${c.id}`);
    const r = await screenCandidate(c.id, actorOf(u));
    refresh(`/recruitment/admin/candidates/${c.id}`, "/recruitment/admin/candidates");
    if (!r.ok) throw new RecError(r.error ?? "AI screening failed.");
  }, "Screened again.");
}

// ---- interviews
export async function searchPeopleAction(q: string): Promise<Person[]> {
  await assertRecruiter();
  const s = q.trim().slice(0, 80);
  return s.length >= 1 ? searchPeople(s, 8) : [];
}

export async function candidateOptionsAction(q: string): Promise<{ id: string; name: string; jobTitle: string; rounds: number; roundNames: string[]; done: number }[]> {
  const u = await assertRecruiter();
  const like = `%${q.trim().slice(0, 80).replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return rowsOf<{ id: string; name: string; job_title: string; interview_rounds: number; round_names: string[]; done: number }>(await db.execute(sql`
    select c.id, c.name, j.title as job_title, j.interview_rounds, j.round_names,
      (select count(*)::int from rec_interviews i where i.candidate_id = c.id and i.status <> 'cancelled') as done
    from rec_candidates c join rec_jobs j on j.id = c.job_id
    where ${inDepartments(u, sql`c.department_id`)} and c.status not in ('hired', 'rejected') and (c.name ilike ${like} or c.email ilike ${like})
    order by c.created_at desc limit 12`)).map((r) => ({ id: r.id, name: r.name, jobTitle: r.job_title, rounds: r.interview_rounds, roundNames: Array.isArray(r.round_names) ? r.round_names : [], done: r.done }));
}

export async function scheduleInterviewAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const u = await assertRecruiter();
    const v = interviewInput.parse(input);
    await candidateFor(u, v.candidateId);
    if (!(await activePerson(v.interviewerId))) throw new RecError("Choose an interviewer from the App Hub's people.");
    const id = await scheduleInterview(v, { ...actorOf(u), email: u.email });
    refresh("/recruitment/admin/interviews", "/recruitment/admin/pipeline", `/recruitment/admin/candidates/${v.candidateId}`);
    return { id };
  }, "Interview scheduled. The interviewer and the candidate were told.");
}

export async function feedbackAction(id: string, input: unknown): Promise<ActionResult<{ lastRoundPassed: boolean; candidateId: string }>> {
  return run(async () => {
    const u = await assertRecruiter();
    const iv = await getInterview(uuid.parse(id));
    if (!iv) throw new RecError("That interview no longer exists.");
    checkDepartment(u, iv.departmentId);
    const r = await recordFeedback(iv.id, feedbackInput.parse(input), actorOf(u));
    refresh("/recruitment/admin/interviews", `/recruitment/admin/candidates/${iv.candidateId}`);
    return r;
  }, "Feedback saved.");
}

export async function cancelInterviewAction(id: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const iv = await getInterview(uuid.parse(id));
    if (!iv) throw new RecError("That interview no longer exists.");
    checkDepartment(u, iv.departmentId);
    await cancelInterview(iv.id, actorOf(u));
    refresh("/recruitment/admin/interviews", `/recruitment/admin/candidates/${iv.candidateId}`);
  }, "Interview cancelled.");
}

// ---- offers
export async function createOfferAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const u = await assertRecruiter();
    const v = offerInput.parse(input);
    await candidateFor(u, v.candidateId);
    const id = await createOffer(v, actorOf(u));
    refresh("/recruitment/admin/offers", `/recruitment/admin/candidates/${v.candidateId}`);
    return { id };
  }, "Offer drafted. Generate the letter, then send it.");
}

async function offerFor(u: SessionUser, id: string) {
  const o = await getOffer(uuid.parse(id));
  if (!o) throw new RecError("That offer no longer exists.");
  checkDepartment(u, o.departmentId);
  return o;
}

export async function generateLetterAction(id: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const o = await offerFor(u, id);
    await generateLetter(o.id, actorOf(u));
    refresh("/recruitment/admin/offers", `/recruitment/admin/candidates/${o.candidateId}`);
  }, "Offer letter generated.");
}

export async function sendOfferAction(id: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const o = await offerFor(u, id);
    await sendOffer(o.id, actorOf(u));
    refresh("/recruitment/admin/offers", "/recruitment/admin/pipeline", `/recruitment/admin/candidates/${o.candidateId}`);
  }, "Offer sent. The candidate can accept or decline from the link in the email.");
}

export async function withdrawOfferAction(id: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertRecruiter();
    const o = await offerFor(u, id);
    await withdrawOffer(o.id, actorOf(u));
    refresh("/recruitment/admin/offers", `/recruitment/admin/candidates/${o.candidateId}`);
  }, "Offer withdrawn.");
}

// ---- settings (global recruiters)
export async function saveDepartmentAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    await assertGlobal();
    const v = departmentInput.parse(input);
    if (v.headUserId && !(await activePerson(v.headUserId))) throw new RecError("Choose the head from the App Hub's people.");
    const d = await saveDepartment(id ? uuid.parse(id) : null, v);
    refresh("/recruitment/admin/settings");
    return { id: d };
  }, "Department saved.");
}

export async function setDepartmentActiveAction(id: string, active: boolean): Promise<ActionResult> {
  return run(async () => {
    await assertGlobal();
    await setDepartmentActive(uuid.parse(id), active);
    refresh("/recruitment/admin/settings", "/recruitment");
  }, active ? "Department reactivated." : "Department deactivated.");
}

export async function deleteDepartmentAction(id: string): Promise<ActionResult<"deleted" | "deactivated">> {
  return run(async () => {
    await assertGlobal();
    const r = await deleteDepartment(uuid.parse(id));
    refresh("/recruitment/admin/settings");
    return r;
  });
}

/** Makes a hub user a department's manager: they see that department's jobs, candidates, interviews and offers (and its tile). */
export async function addRecruiterAction(userId: string, departmentId: string): Promise<ActionResult> {
  return run(async () => {
    const u = await assertGlobal();
    const p = await activePerson(uuid.parse(userId));
    if (!p) throw new RecError("Choose a person from the App Hub.");
    const dept = uuid.parse(departmentId);
    const [d] = rowsOf<{ id: string }>(await db.execute(sql`select id from rec_departments where id = ${dept} and is_active`));
    if (!d) throw new RecError("Choose an active department.");
    await addRecruiter(p.id, d.id, u.id);
    refresh("/recruitment/admin/settings");
  }, "Department manager added.");
}

export async function removeRecruiterAction(id: string): Promise<ActionResult> {
  return run(async () => {
    await assertGlobal();
    await removeRecruiter(uuid.parse(id));
    refresh("/recruitment/admin/settings");
  }, "Access removed.");
}

export async function saveRoundNamesAction(names: string[]): Promise<ActionResult> {
  return run(async () => {
    await assertGlobal();
    const list = z.array(z.string().trim().min(1).max(60)).max(30).parse(names.filter((n) => n.trim()));
    await saveRoundNames([...new Set(list)]);
    refresh("/recruitment/admin/settings");
  }, "Round names saved.");
}

export async function saveEmailTemplatesAction(input: Record<string, EmailTemplate>): Promise<ActionResult> {
  return run(async () => {
    await assertGlobal();
    const t = z.object({ subject: z.string().trim().min(1, "Every email needs a subject.").max(200), body: z.string().trim().min(1, "Every email needs a body.").max(5000) });
    const out = Object.fromEntries(EMAIL_KEYS.map((k) => [k, t.parse(input[k])])) as Record<EmailKey, EmailTemplate>;
    await saveEmailTemplates(out);
    refresh("/recruitment/admin/settings");
  }, "Email templates saved.");
}

