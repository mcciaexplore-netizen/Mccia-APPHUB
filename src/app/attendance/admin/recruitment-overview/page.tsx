import Link from "next/link";
import { Briefcase } from "lucide-react";
import { Card, PageHeader } from "@/components/attendance/ui";
import { requireAdmin } from "@/lib/attendance/dal";
import { recruitmentOverview } from "@/lib/recruitment/overview";

export const metadata = { title: "Recruitment · Attendance Admin" };

/** HR's cross-department hiring summary, from the Recruitment module (read-only), with a link to the full Recruitment admin. */
export default async function RecruitmentOverviewPage() {
  await requireAdmin();
  const o = await recruitmentOverview();
  if (!o) {
    return (
      <>
        <PageHeader title="Recruitment" subtitle="Cross-department hiring summary." />
        <Card title="Not available" icon={Briefcase} iconTone="orange"><p className="text-sm att-muted">The Recruitment module is switched off, or its database script has not been run yet.</p></Card>
      </>
    );
  }
  const tiles = [["Open positions", o.openPositions], ["Applications this month", o.applicationsThisMonth], ["Interviews this week", o.interviewsThisWeek], ["Offers pending", o.offersPending]] as const;
  return (
    <>
      <PageHeader title="Recruitment" subtitle="Cross-department hiring summary." />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([l, v]) => <div key={l} className="att-card p-4"><p className="text-2xl font-bold tabular-nums">{v}</p><p className="text-xs att-muted">{l}</p></div>)}
      </div>
      <Card title="By department" icon={Briefcase} iconTone="green">
        <div className="table-wrap"><table>
          <thead><tr><th>Department</th><th className="text-right">Open positions</th><th className="text-right">Candidates this month</th><th className="text-right">Offers pending</th></tr></thead>
          <tbody>{o.byDepartmentOpen.map((d) => <tr key={d.department}><td className="font-semibold">{d.department}</td><td className="text-right tabular-nums">{d.open}</td><td className="text-right tabular-nums">{d.candidatesMonth}</td><td className="text-right tabular-nums">{d.offersPending}</td></tr>)}</tbody>
        </table></div>
        <Link href="/recruitment/admin" className="btn btn-primary btn-sm mt-4">Open Recruitment admin</Link>
      </Card>
    </>
  );
}
