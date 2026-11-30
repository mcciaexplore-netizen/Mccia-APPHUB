import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { ApplyForm } from "@/components/recruitment/ApplyForm";
import { Badge, JobTypeBadge, StageBadge } from "@/components/recruitment/ui";
import { startInternalExtraUpload, startInternalUpload, submitInternalApplication } from "@/lib/recruitment/actions/apply";
import { db, rowsOf } from "@/lib/recruitment/db";
import { requireStaff, UUID_RE } from "@/lib/recruitment/dal";
import { getForm } from "@/lib/recruitment/forms";
import { getJob } from "@/lib/recruitment/jobs";
import type { RecStage } from "@/lib/recruitment/rec.manifest";

export const metadata = { title: "Job · Recruitment · MCCIA App Hub" };

/** One open job: the description, requirements and department, and the internal application form (pre-filled from the person's profile). */
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff();
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const job = await getJob(id);
  if (!job || job.status !== "open") notFound();
  const [form, [mine]] = await Promise.all([
    job.formId ? getForm(job.formId) : Promise.resolve(null),
    Promise.resolve(rowsOf<{ status: RecStage }>(await db.execute(sql`select status from rec_candidates where job_id = ${job.id} and applicant_user_id = ${user.id} order by created_at desc limit 1`))),
  ]);
  const token = form?.isActive ? form.publicToken : null;
  return (
    <div className="page-enter grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      <article className="glass space-y-5 p-6">
        <div className="space-y-2">
          <Link href="/recruitment" className="text-sm text-muted hover:text-primary">← Open jobs</Link>
          <h1 className="text-2xl font-bold text-ink">{job.title}</h1>
          <div className="flex flex-wrap gap-2"><Badge>{job.department}</Badge><JobTypeBadge type={job.jobType} /><Badge tone="neutral">{job.vacancies} {job.vacancies === 1 ? "vacancy" : "vacancies"}</Badge></div>
        </div>
        <section><h2 className="mb-2 text-base font-bold text-ink">About the role</h2><p className="whitespace-pre-line text-sm leading-relaxed text-ink">{job.description || "—"}</p></section>
        <section><h2 className="mb-2 text-base font-bold text-ink">Requirements</h2><p className="whitespace-pre-line text-sm leading-relaxed text-ink">{job.requirements || "—"}</p></section>
      </article>
      <section id="apply" className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Apply for this position</h2>
        {mine && mine.status !== "rejected" ? (
          <div className="glass space-y-2 p-5 text-sm text-ink">
            <p>You have already applied. Current stage: <StageBadge stage={mine.status} /></p>
            <Link href="/recruitment/my-applications" className="btn btn-ghost btn-sm">My applications</Link>
          </div>
        ) : (
          <ApplyForm
            internal
            fields={token && form ? form.fields : []}
            prefill={{ name: user.name, email: user.email, phone: user.phone ?? undefined }}
            upload={startInternalUpload.bind(null, job.id)}
            extraUpload={token ? startInternalExtraUpload.bind(null, job.id, token) : undefined}
            submit={submitInternalApplication.bind(null, job.id, token)}
          />
        )}
      </section>
    </div>
  );
}
