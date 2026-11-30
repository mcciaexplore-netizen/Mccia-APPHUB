import "server-only";
import { sql } from "drizzle-orm";
import { db, rowsOf } from "./db";
import { recEnabled } from "./flags";
import { GLOBAL_HUB_ROLES } from "./host-adapter";

/**
 * Who sees the Recruitment tile on the hub's home: the HR Admin (and the Support / Super Admin) and department managers, whether or not the
 * application was ticked for them in Administrator; nobody else, even if it was. The application itself (address /recruitment) is still
 * added once in Administrator → Applications. While Recruitment is switched off nobody sees the tile, and its tables are never read (so
 * the home page cannot break before scripts/apply-0056-recruitment.sql has run).
 */

export const REC_APP_URL = /^\/recruitment\/?$/;

async function mayRecruit(user: { id: string; role: string }): Promise<boolean> {
  if ((GLOBAL_HUB_ROLES as readonly string[]).includes(user.role)) return true;
  try {
    const [r] = rowsOf<{ yes: boolean }>(await db.execute(sql`
      select exists (select 1 from rec_dept_admins a join rec_departments d on d.id = a.department_id where a.user_id = ${user.id} and d.is_active) as yes`));
    return !!r?.yes;
  } catch {
    return false;
  }
}

/**
 * Applies the rule to a user's tiles. `apps` are the tiles they would otherwise see; `recruitmentApp` loads the active Recruitment
 * application (asked only when it must be added).
 */
export async function withRecruitmentTile<T extends { url: string }>(user: { id: string; role: string }, apps: T[], recruitmentApp: () => Promise<T | null>): Promise<T[]> {
  const others = apps.filter((a) => !REC_APP_URL.test(a.url));
  if (!recEnabled() || !(await mayRecruit(user))) return others;
  if (others.length < apps.length) return apps; // ticked for them already: keep it where it was
  const own = await recruitmentApp();
  return own ? [...others, own] : others;
}
