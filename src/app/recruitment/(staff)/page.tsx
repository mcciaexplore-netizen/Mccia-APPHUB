import Link from "next/link";
import { sql } from "drizzle-orm";
import { Briefcase, Search, Users } from "lucide-react";
import { Empty, JobTypeBadge, PageTitle } from "@/components/recruitment/ui";
import { requireStaff } from "@/lib/recruitment/dal";
import { listDepartments } from "@/lib/recruitment/departments";
import { listJobs } from "@/lib/recruitment/jobs";
import { JOB_TYPE_LABEL, REC_JOB_TYPES } from "@/lib/recruitment/rec.manifest";

export const metadata = { title: "Open jobs · Recruitment · MCCIA App Hub" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** The jobs board: every open position in an active department, filtered by department and type, searched by title. */
export default async function JobsBoard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaff();
  const sp = await searchParams;
  const f = { dept: one(sp.dept), type: one(sp.type), q: one(sp.q) };
  const [jobs, departments] = await Promise.all([
    listJobs({ scope: sql`j.status = 'open' and d.is_active`, departmentId: /^[0-9a-f-]{36}$/i.test(f.dept) ? f.dept : undefined, jobType: (REC_JOB_TYPES as readonly string[]).includes(f.type) ? f.type : undefined, q: f.q }),
    listDepartments({ activeOnly: true }),
  ]);
  return (
    <div className="page-enter space-y-5">
      <PageTitle title="Open jobs" subtitle="Positions open at MCCIA. Staff can apply for internal positions here." />
      <form className="glass flex flex-wrap items-end gap-3 p-4" role="search">
        <label className="min-w-48 flex-1"><span className="label-xs mb-1 block">Search</span>
          <span className="relative block"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-subtle" aria-hidden />
            <input className="input pl-9" name="q" defaultValue={f.q} placeholder="Job title" /></span></label>
        <label><span className="label-xs mb-1 block">Department</span>
          <select className="input" name="dept" defaultValue={f.dept}><option value="">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label><span className="label-xs mb-1 block">Type</span>
          <select className="input" name="type" defaultValue={f.type}><option value="">All types</option>{REC_JOB_TYPES.map((t) => <option key={t} value={t}>{JOB_TYPE_LABEL[t]}</option>)}</select></label>
        <button className="btn btn-primary btn-sm">Filter</button>
        {(f.q || f.dept || f.type) && <Link href="/recruitment" className="btn btn-ghost btn-sm">Clear</Link>}
      </form>
      {jobs.length === 0 ? (
        <Empty>No open positions{f.q || f.dept || f.type ? " match" : " right now"}.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {jobs.map((j) => (
            <article key={j.id} className="glass flex flex-col gap-3 p-5" data-job={j.id}>
              <div className="flex items-start justify-between gap-2">
                <span className="icon-tile inline-flex h-10 w-10 items-center justify-center rounded-[10px] bg-blue-tint text-primary"><Briefcase size={18} aria-hidden /></span>
                <JobTypeBadge type={j.jobType} />
              </div>
              <div>
                <h2 className="text-lg font-bold leading-snug text-ink"><Link href={`/recruitment/jobs/${j.id}`} className="hover:text-primary">{j.title}</Link></h2>
                <p className="text-sm text-muted">{j.department}</p>
              </div>
              <p className="line-clamp-3 text-sm text-muted">{j.description}</p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                <span className="flex items-center gap-1.5 text-xs text-subtle"><Users size={14} aria-hidden /> {j.vacancies} {j.vacancies === 1 ? "vacancy" : "vacancies"}</span>
                <Link href={`/recruitment/jobs/${j.id}#apply`} className="btn btn-primary btn-sm">Apply</Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
