"use server";

import { after } from "next/server";
import { screenCandidate } from "../ai";
import { createApplication, openJob, startExtraUpload, startResumeUpload } from "../candidates";
import { assertStaff, RecError, run, type ActionResult } from "../dal";
import { recEnabled } from "../flags";
import { formByToken } from "../forms";
import { answerOffer } from "../offers";
import { applicationInput, uuid } from "../validation";

/**
 * Applying. The public form (/apply/<token>, no sign-in: the form's token is the key) and a staff member's internal application (signed
 * in, pre-filled from their hub profile). Both upload the resume first (an upload link), then send the form. Once the "thank you" has gone
 * back, the AI screens the resume in the background.
 */

async function publicForm(token: string) {
  if (!recEnabled()) throw new RecError("Applications are closed.");
  const form = await formByToken(token);
  if (!form || !form.isActive) throw new RecError("This application form is closed.");
  return form;
}

export async function startPublicUpload(token: string, fileName: string, size: number): Promise<ActionResult<{ uploadId: string; url: string; contentType: string }>> {
  return run(async () => {
    await publicForm(token);
    return startResumeUpload(String(fileName).slice(0, 200), Number(size));
  });
}

export async function submitPublicApplication(token: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const form = await publicForm(token);
    const v = applicationInput.parse(input);
    const jobId = form.jobId ?? v.jobId;
    if (!jobId) throw new RecError("Choose the job you are applying for.");
    const job = await openJob(jobId);
    if (!job) throw new RecError("This job is no longer taking applications.");
    const r = await createApplication(v, { job, formId: form.id, fields: form.fields, internalUserId: null });
    after(() => screenCandidate(r.id).then(() => undefined));
    return r;
  });
}

/** A file for one of the form's file questions (after the resume, which fixes the applicant's id). */
export async function startPublicExtraUpload(token: string, uploadId: string, fieldId: string, fileName: string, size: number): Promise<ActionResult<{ url: string; contentType: string; key: string }>> {
  return run(async () => {
    const form = await publicForm(token);
    if (!form.fields.some((f) => f.id === fieldId && f.type === "file")) throw new RecError("That question does not take a file.");
    return startExtraUpload(String(uploadId), String(fieldId), String(fileName).slice(0, 200), Number(size));
  });
}

/** Internal: the job's own form's questions, if it has one; otherwise just the standard ones. */
export async function startInternalUpload(jobId: string, fileName: string, size: number): Promise<ActionResult<{ uploadId: string; url: string; contentType: string }>> {
  return run(async () => {
    await assertStaff();
    if (!(await openJob(uuid.parse(jobId)))) throw new RecError("This job is no longer taking applications.");
    return startResumeUpload(String(fileName).slice(0, 200), Number(size));
  });
}

export async function startInternalExtraUpload(jobId: string, formToken: string, uploadId: string, fieldId: string, fileName: string, size: number): Promise<ActionResult<{ url: string; contentType: string; key: string }>> {
  return run(async () => {
    await assertStaff();
    const form = await formByToken(String(formToken));
    if (!form || form.jobId !== jobId || !form.fields.some((f) => f.id === fieldId && f.type === "file")) throw new RecError("That question does not take a file.");
    return startExtraUpload(String(uploadId), String(fieldId), String(fileName).slice(0, 200), Number(size));
  });
}

export async function submitInternalApplication(jobId: string, formToken: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const u = await assertStaff();
    const job = await openJob(uuid.parse(jobId));
    if (!job) throw new RecError("This job is no longer taking applications.");
    const form = formToken ? await formByToken(formToken) : null;
    const v = applicationInput.parse(input);
    const r = await createApplication({ ...v, email: v.email || u.email }, { job, formId: form?.jobId === job.id ? form.id : null, fields: form?.jobId === job.id ? form.fields : [], internalUserId: u.id });
    after(() => screenCandidate(r.id).then(() => undefined));
    return r;
  });
}

/** The candidate's answer to an offer, from /offer/<token>. */
export async function answerOfferAction(token: string, accept: boolean): Promise<ActionResult<{ status: string }>> {
  return run(async () => {
    if (!recEnabled()) throw new RecError("Not found.");
    const o = await answerOffer(String(token), !!accept);
    return { status: o.status };
  });
}
