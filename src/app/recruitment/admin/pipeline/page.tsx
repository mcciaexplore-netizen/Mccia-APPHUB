import { PipelineBoard } from "@/components/recruitment/PipelineBoard";
import { PageTitle, daysSince } from "@/components/recruitment/ui";
import { listCandidates } from "@/lib/recruitment/candidates";
import { requireRecruiter } from "@/lib/recruitment/dal";
import { listDepartments } from "@/lib/recruitment/departments";
import { listJobs } from "@/lib/recruitment/jobs";
import { candidatesScope, jobsScope, serverNow } from "@/lib/recruitment/scope";

export const metadata = { title: "Pipeline · Recruitment Admin · MCCIA App Hub" };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const UUID = /^[0-9a-f-]{36}$/i;
const PALETTE = ["#2a6b7c", "#7c3aed", "#d97706", "#0b63ad", "#16a34a", "#db2777", "#0f766e", "#9333ea"];

/** Every candidate in the recruiter's departments, by stage, filtered by department and job. Rejected shows the last 30 days. */
export default async function Pipeline({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRecruiter();
  const sp = await searchParams;
  const f = { dept: one(sp.dept), job: one(sp.job) };
  const [rows, departments, jobs] = await Promise.all([
    listCandidates({ scope: candidatesScope(user), departmentId: UUID.test(f.dept) ? f.dept : undefined, jobId: UUID.test(f.job) ? f.job : undefined }, 2000),
    listDepartments({ ids: user.departmentIds }),
    listJobs({ scope: jobsScope(user) }),
  ]);
  const color = new Map(departments.map((d, i) => [d.id, PALETTE[i % PALETTE.length]]));
  const now = serverNow();
  const cards = rows
    .filter((r) => r.status !== "rejected" || daysSince(r.statusChangedAt, now) <= 30)
    .map((r) => ({ id: r.id, name: r.name, jobTitle: r.jobTitle, department: r.department, departmentColor: color.get(r.departmentId) ?? "#64748b", aiScore: r.aiScore, days: daysSince(r.statusChangedAt, now), status: r.status }));
  return (
    <div className="page-enter space-y-5">
      <PageTitle title="Pipeline" subtitle="Drag a candidate to another column to move them." />
      <form className="glass flex flex-wrap items-end gap-3 p-4">
        <label><span className="label-xs mb-1 block">Department</span><select className="input" name="dept" defaultValue={f.dept}><option value="">All</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label><span className="label-xs mb-1 block">Job</span><select className="input max-w-64" name="job" defaultValue={f.job}><option value="">All jobs</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</select></label>
        <button className="btn btn-primary btn-sm">Filter</button>
      </form>
      <PipelineBoard key={`${f.dept}|${f.job}|${cards.map((c) => c.id + c.status).join()}`} cards={cards} />
    </div>
  );
}
