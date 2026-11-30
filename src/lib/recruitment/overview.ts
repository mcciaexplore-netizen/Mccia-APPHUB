import "server-only";
import { sql } from "drizzle-orm";
import { dashboard, type Dashboard } from "./dashboard";
import { db, rowsOf } from "./db";
import { recEnabled } from "./flags";

/**
 * For HR Admin → Recruitment (in Attendance Admin): the cross-department summary, read-only. Every department, whoever asks: the page is
 * for HR, who already see everyone. Null while Recruitment is switched off or its tables are not there yet.
 */
export type Overview = Dashboard & { byDepartmentOpen: { department: string; open: number; candidatesMonth: number; offersPending: number }[] };

export async function recruitmentOverview(): Promise<Overview | null> {
  if (!recEnabled()) return null;
  try {
    const d = await dashboard(() => sql`true`);
    const rows = rowsOf<{ department: string; open: number; candidates_month: number; offers_pending: number }>(await db.execute(sql`
      select d.name as department,
        (select coalesce(sum(j.vacancies), 0)::int from rec_jobs j where j.department_id = d.id and j.status = 'open') as open,
        (select count(*)::int from rec_candidates c where c.department_id = d.id
          and date_trunc('month', c.created_at at time zone 'Asia/Kolkata') = date_trunc('month', now() at time zone 'Asia/Kolkata')) as candidates_month,
        (select count(*)::int from rec_offers o where o.department_id = d.id and o.status in ('draft', 'sent')) as offers_pending
      from rec_departments d where d.is_active order by d.name`));
    return { ...d, byDepartmentOpen: rows.map((r) => ({ department: r.department, open: r.open, candidatesMonth: r.candidates_month, offersPending: r.offers_pending })) };
  } catch {
    return null;
  }
}
