import "server-only";
import { cache } from "react";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, rowsOf } from "./db";
import { appAdmins, appStaff, apps, departments, userAppAccess, users, type User } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { getCurrentUser as hostCurrentUser } from "@/lib/permissions";
import { notifyUsers } from "@/lib/notifications";
import { escapeHtml, sendMail as hostSendMail, type MailResult } from "@/lib/mail";
import { siteUrl as hostSiteUrl } from "@/lib/site-url";
import { DESIGN_ADMIN_URL_PATTERN, DESIGN_TEAM_URL_PATTERN, designRolesFor, type DesignRole } from "./design.manifest";

/**
 * The only file in the DesignDesk module that knows about the host: its session, its users, departments, application access,
 * notifications, email and address. Everything else asks here, the same way Cab Booking and IVR-CRM do.
 */

export type { DesignRole };
export type DesignUser = { id: string; name: string; email: string; roles: DesignRole[]; hubRole: User["role"]; department: string | null };
export type Access = { status: "anonymous" } | { status: "ok"; user: DesignUser };
export type Person = { id: string; name: string; email: string };

const appHolders = (pattern: string) => sql`select ua.user_id from user_app_access ua
  join apps a on a.id = ua.app_id
  join departments d on d.id = a.department_id
  join users u on u.id = ua.user_id
  where a.is_active and d.is_active and a.status <> 'unavailable' and a.url ~ ${pattern} and u.is_active and u.status = 'approved'`;

/**
 * One query: whether the person has been given Design Team Forms (URL /design) and Design Admin (URL /design/admin), and whether they are
 * one of Design Admin's App Admins (the leads) or App Staff (the designers).
 */
async function standing(userId: string): Promise<{ teamAccess: boolean; adminAccess: boolean; adminAppAdmin: boolean; adminAppStaff: boolean }> {
  const res = await db.execute(sql`
    select coalesce(bool_or(a.url ~ ${DESIGN_TEAM_URL_PATTERN} and ua.user_id is not null), false) as team_access,
      coalesce(bool_or(a.url ~ ${DESIGN_ADMIN_URL_PATTERN} and ua.user_id is not null), false) as admin_access,
      coalesce(bool_or(a.url ~ ${DESIGN_ADMIN_URL_PATTERN} and aa.user_id is not null), false) as admin_app_admin,
      coalesce(bool_or(a.url ~ ${DESIGN_ADMIN_URL_PATTERN} and st.user_id is not null), false) as admin_app_staff
    from apps a
    join departments d on d.id = a.department_id
    left join user_app_access ua on ua.app_id = a.id and ua.user_id = ${userId}
    left join app_admins aa on aa.app_id = a.id and aa.user_id = ${userId}
    left join app_staff st on st.app_id = a.id and st.user_id = ${userId}
    where a.is_active and d.is_active and a.status <> 'unavailable' and (a.url ~ ${DESIGN_TEAM_URL_PATTERN} or a.url ~ ${DESIGN_ADMIN_URL_PATTERN})`);
  const r = rowsOf<{ team_access: boolean; admin_access: boolean; admin_app_admin: boolean; admin_app_staff: boolean }>(res)[0];
  return { teamAccess: !!r?.team_access, adminAccess: !!r?.admin_access, adminAppAdmin: !!r?.admin_app_admin, adminAppStaff: !!r?.admin_app_staff };
}

async function departmentName(id: string | null): Promise<string | null> {
  if (!id) return null;
  const [d] = await db.select({ name: departments.name }).from(departments).where(eq(departments.id, id)).limit(1);
  return d?.name ?? null;
}

/** Who is asking and their roles here (see design.manifest.ts). Any signed-in hub user is "ok", with or without roles. */
export const resolveAccess = cache(async (): Promise<Access> => {
  const host = await hostCurrentUser();
  if (!host) return { status: "anonymous" };
  const [s, department] = await Promise.all([standing(host.id), departmentName(host.homeDepartmentId)]);
  const roles = designRolesFor({ hubRole: host.role, teamAccess: s.teamAccess, adminAccess: s.adminAccess, adminAppAdmin: s.adminAppAdmin, adminAppStaff: s.adminAppStaff });
  return { status: "ok", user: { id: host.id, name: host.name, email: host.email, roles, hubRole: host.role, department } };
});

/** Whether the person is still on the temporary password they were emailed. */
export const needsOwnPassword = async () => !!(await hostCurrentUser())?.mustChangePassword;

/** The designers: Design Admin's App Staff who also hold it, by name. */
export async function listDesigners(): Promise<Person[]> {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(sql`${users.id} in (${appHolders(DESIGN_ADMIN_URL_PATTERN)}) and ${users.id} in (select st.user_id from app_staff st join apps a on a.id = st.app_id where a.url ~ ${DESIGN_ADMIN_URL_PATTERN})`)
    .orderBy(asc(users.name));
}

/** The App Admins of Design Admin who also hold it (the leads), by name. With none, the Support Admins stand in, so nothing goes unnoticed. */
export async function listLeads(): Promise<Person[]> {
  const leads = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(sql`${users.id} in (${appHolders(DESIGN_ADMIN_URL_PATTERN)}) and ${users.id} in (select aa.user_id from app_admins aa join apps a on a.id = aa.app_id where a.url ~ ${DESIGN_ADMIN_URL_PATTERN})`)
    .orderBy(asc(users.name));
  if (leads.length) return leads;
  return db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(and(eq(users.role, "head_admin"), eq(users.isActive, true), eq(users.status, "approved")));
}

/** Who a ticket may be given to: the creative team (leads hold Design Admin too). */
export async function listAssignable(): Promise<Person[]> {
  const [d, l] = await Promise.all([listDesigners(), listLeads()]);
  const byId = new Map([...d, ...l].map((p) => [p.id, p]));
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function isAssignable(userId: string): Promise<boolean> {
  return (await listAssignable()).some((p) => p.id === userId);
}

/** For searching tickets by who asked: the ids of hub users whose name matches an ILIKE pattern, as a subquery. */
export const peopleNamedLike = (pattern: string) => sql`select ${users.id} from ${users} where ${users.name} ilike ${pattern}`;

/** These hub users (active or not), by id. */
export async function peopleByIds(ids: (string | null | undefined)[]): Promise<Map<string, Person>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return new Map();
  const rows = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, want));
  return new Map(rows.map((r) => [r.id, r]));
}

/** The organisation departments people belong to, for the request form's department list. */
export async function listDepartmentNames(): Promise<string[]> {
  const rows = await db
    .select({ name: departments.name })
    .from(departments)
    .where(and(eq(departments.kind, "organisation"), eq(departments.isActive, true)))
    .orderBy(asc(departments.name));
  return rows.map((r) => r.name);
}

/** The hub bell. Never throws. `link` is a page of this site. */
export async function notify(notices: { userId: string; title: string; body?: string; link?: string; key: string }[]): Promise<void> {
  await notifyUsers(notices.map((n) => ({ userId: n.userId, kind: "design", title: n.title, body: n.body ?? null, link: n.link ?? null, dedupeKey: `design:${n.key}` })));
}

/** Email through the hub's SMTP settings. Plain text is turned into simple HTML. Never throws. */
export async function sendMail(to: string, subject: string, text: string): Promise<MailResult> {
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#0f172a">${text
    .split("\n")
    .map((line) => (/^https?:\/\//.test(line.trim()) ? `<a href="${escapeHtml(line.trim())}">${escapeHtml(line.trim())}</a>` : escapeHtml(line)))
    .join("<br>")}</div>`;
  try {
    return await hostSendMail(to, subject, html);
  } catch {
    return "failed";
  }
}

/** This site's address, for links in emails. */
export const siteUrl = () => hostSiteUrl();

// ── The design team: who is on it, and adding / changing / removing people (Design → Settings → Team) ───────────────────────────────

export type TeamRole = "designer" | "lead";
export type TeamMemberRow = Person & { role: TeamRole };

/** Design Admin's application(s) (URL /design/admin): what being on the team is recorded against. */
async function designAdminAppIds(): Promise<string[]> {
  const rows = await db.select({ id: apps.id }).from(apps).where(sql`${apps.url} ~ ${DESIGN_ADMIN_URL_PATTERN} and ${apps.isActive}`);
  return rows.map((r) => r.id);
}

/** Everyone on the design team: Design Admin's App Admins (leads) and App Staff (designers) who hold it, by name. */
export async function listTeamMembers(): Promise<TeamMemberRow[]> {
  const [designers, leads] = await Promise.all([
    listDesigners(),
    db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(sql`${users.id} in (${appHolders(DESIGN_ADMIN_URL_PATTERN)}) and ${users.id} in (select aa.user_id from app_admins aa join apps a on a.id = aa.app_id where a.url ~ ${DESIGN_ADMIN_URL_PATTERN})`),
  ]);
  const out = new Map<string, TeamMemberRow>();
  for (const p of designers) out.set(p.id, { ...p, role: "designer" });
  for (const p of leads) out.set(p.id, { ...p, role: "lead" });
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Active hub users matching a name or email, not on the team yet: who can be added (at most 10). */
export async function searchPeopleForTeam(q: string): Promise<Person[]> {
  const term = q.trim().slice(0, 80);
  if (term.length < 2) return [];
  const on = new Set((await listTeamMembers()).map((m) => m.id));
  const like = `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(sql`${users.isActive} and ${users.status} = 'approved' and (${users.name} ilike ${like} or ${users.email} ilike ${like})`)
    .orderBy(asc(users.name))
    .limit(20);
  return rows.filter((r) => !on.has(r.id)).slice(0, 10);
}

/**
 * Puts a hub user on the design team as a designer or a lead (giving them Design Admin), changes their role, or (role null) takes them
 * off (Design Admin, its App Staff and App Admins). Their tickets stay as they are. Done by a design lead; nobody changes their own
 * place on the team (so a lead cannot lock themselves out). Recorded in the hub's audit log.
 */
export async function setTeamRole(actor: Pick<DesignUser, "id" | "name">, userId: string, role: TeamRole | null): Promise<void> {
  if (userId === actor.id) throw new TeamError("You cannot change your own place on the team. Ask another design lead.");
  const [person] = await db.select({ id: users.id, name: users.name, isActive: users.isActive, status: users.status }).from(users).where(eq(users.id, userId)).limit(1);
  if (!person) throw new TeamError("That person was not found.");
  if (role && (!person.isActive || person.status !== "approved")) throw new TeamError(`${person.name}'s App Hub account is not active.`);
  const appIds = await designAdminAppIds();
  if (!appIds.length) throw new TeamError("The Design Admin application was not found in the App Hub.");
  for (const appId of appIds) {
    if (role) {
      await db.insert(userAppAccess).values({ userId, appId, grantedById: actor.id }).onConflictDoNothing();
      if (role === "lead") {
        await db.insert(appAdmins).values({ appId, userId, addedById: actor.id }).onConflictDoNothing();
        await db.delete(appStaff).where(and(eq(appStaff.appId, appId), eq(appStaff.userId, userId)));
      } else {
        await db.insert(appStaff).values({ appId, userId, addedById: actor.id }).onConflictDoNothing();
        await db.delete(appAdmins).where(and(eq(appAdmins.appId, appId), eq(appAdmins.userId, userId)));
      }
    } else {
      await db.delete(appStaff).where(and(eq(appStaff.appId, appId), eq(appStaff.userId, userId)));
      await db.delete(appAdmins).where(and(eq(appAdmins.appId, appId), eq(appAdmins.userId, userId)));
      await db.delete(userAppAccess).where(and(eq(userAppAccess.appId, appId), eq(userAppAccess.userId, userId)));
    }
  }
  try {
    await writeAudit(actor, [
      {
        action: role ? "design.team.set" : "design.team.remove",
        targetType: "user",
        targetId: userId,
        targetLabel: person.name,
        details: { role: role ?? "removed", via: "Design Admin → Settings → Team" },
      },
    ]);
  } catch {
    // The change stands even if the audit line could not be written.
  }
}

/** A team change that cannot be made (shown as is). */
export class TeamError extends Error {}
