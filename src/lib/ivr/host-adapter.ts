import "server-only";
import { cache } from "react";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db, rowsOf } from "./db";
import { apps, userAppAccess, users } from "@/db/schema";
import { createAccount } from "@/lib/accounts";
import { writeAudit } from "@/lib/audit";
import { isEnvAdmin } from "@/lib/auth";
import { domainsLabel, isEmailAllowed } from "@/lib/domains";
import { deliverInvite, hashToken, tempPassword } from "@/lib/invites";
import { hashPassword } from "@/lib/passwords";
import { agentProfiles } from "@/db/ivr-schema";
import { getCurrentUser as hostCurrentUser } from "@/lib/permissions";
import { IVR_ADMIN_URL_PATTERN, IVR_USER_URL_PATTERN, effectiveRole, ivrRolesFor, type IvrRole } from "./ivr.manifest";

/**
 * The only file in the IVR-CRM module that knows about the host: its session, its users and its application access. Everything else asks
 * here, the same way Cab Booking and Inventory do (src/lib/cabs/host-adapter.ts).
 */

export type { IvrRole };
/** The hub's users table, for the module's joins that show a person's name or email. Nothing in the module writes to it. */
export { users as hubUsers };

export type IvrUser = { id: string; name: string; email: string; roles: IvrRole[]; role: "agent" | "admin" | "super_admin" | null; hubRole: string };
export type Access = { status: "anonymous" } | { status: "ok"; user: IvrUser };

/** The users given the active IVR-CRM application, who are active hub users: the agents. As SQL, for queries that filter on them. */
const agentIdsSql = sql`select ua.user_id from user_app_access ua
  join apps a on a.id = ua.app_id
  join departments d on d.id = a.department_id
  join users u on u.id = ua.user_id
  where a.is_active and d.is_active and a.status <> 'unavailable' and a.url ~ ${IVR_USER_URL_PATTERN} and u.is_active and u.status = 'approved'`;

/** `column in (the agents)`: for raw SQL and query-builder filters alike. */
export const isIvrAgent = (column: SQL | ReturnType<typeof sql.raw> | typeof users.id): SQL => sql`${column} in (${agentIdsSql})`;

/**
 * One query: whether the person has been given the IVR-CRM application (URL /ivr) and whether they have been given the IVR-CRM Admin
 * application (URL /ivr/admin). Having the application is all that counts: their hub role, and whether they are listed among its App
 * Admins, make no difference. Only active applications in active categories count, and not one marked Unavailable (the head admin, who
 * opens it to test, does not depend on this).
 */
async function ivrStanding(userId: string): Promise<{ userAccess: boolean; adminAccess: boolean }> {
  const res = await db.execute(sql`
    select coalesce(bool_or(a.url ~ ${IVR_USER_URL_PATTERN} and ua.user_id is not null), false) as user_access,
      coalesce(bool_or(a.url ~ ${IVR_ADMIN_URL_PATTERN} and ua.user_id is not null), false) as admin_access
    from apps a
    join departments d on d.id = a.department_id
    left join user_app_access ua on ua.app_id = a.id and ua.user_id = ${userId}
    where a.is_active and d.is_active and a.status <> 'unavailable' and (a.url ~ ${IVR_USER_URL_PATTERN} or a.url ~ ${IVR_ADMIN_URL_PATTERN})`);
  const r = rowsOf<{ user_access: boolean; admin_access: boolean }>(res)[0];
  return { userAccess: !!r?.user_access, adminAccess: !!r?.admin_access };
}

/** Who is asking and their roles here (see ivr.manifest.ts). Someone signed in with no role at all is still "ok", with no roles. */
export const resolveAccess = cache(async (): Promise<Access> => {
  const host = await hostCurrentUser();
  if (!host) return { status: "anonymous" };
  const standing = await ivrStanding(host.id);
  const roles = ivrRolesFor({ hubRole: host.role, userAccess: standing.userAccess, adminAccess: standing.adminAccess });
  return { status: "ok", user: { id: host.id, name: host.name, email: host.email, roles, role: effectiveRole(roles), hubRole: host.role } };
});

/** Whether the person is still on the temporary password they were emailed: they must choose their own before using the module. */
export const needsOwnPassword = async () => !!(await hostCurrentUser())?.mustChangePassword;

export const hasAnyRole = (user: Pick<IvrUser, "roles"> | null | undefined, roles: readonly IvrRole[]) => !!user && roles.some((r) => user.roles.includes(r));

/** An agent with what IVR-CRM keeps about them: where Smartflo rings them (their profile phone, else their hub phone) and their Smartflo agent. */
export type IvrAgent = { id: string; name: string; email: string; phone: string | null; softphoneExtension: string | null; smartfloAgentId: string | null };

const agentCols = {
  id: users.id,
  name: users.name,
  email: users.email,
  phone: sql<string | null>`coalesce(${agentProfiles.phone}, ${users.phone})`,
  softphoneExtension: agentProfiles.softphoneExtension,
  smartfloAgentId: agentProfiles.smartfloAgentId,
};

/** Everyone given the IVR-CRM application (the agents), by name. */
export async function listIvrAgents(): Promise<IvrAgent[]> {
  return db.select(agentCols).from(users).leftJoin(agentProfiles, eq(agentProfiles.userId, users.id)).where(isIvrAgent(users.id)).orderBy(asc(users.name));
}

/** These people (agents or not, active or not), with what IVR-CRM keeps about them. For matching calls to whoever handled them. */
export async function listPeople(ids?: string[]): Promise<IvrAgent[]> {
  if (ids && !ids.length) return [];
  const q = db.select(agentCols).from(users).leftJoin(agentProfiles, eq(agentProfiles.userId, users.id));
  return ids ? q.where(inArray(users.id, ids)) : q.where(sql`${users.id} in (select user_id from ivr_agent_profiles)`);
}

/**
 * The people a Smartflo call can belong to: everyone given IVR-CRM, plus anyone who has an IVR-CRM profile (an agent whose access was
 * taken away keeps their past calls). Other hub users never count, so another department's call is never pinned on someone by phone.
 */
export async function listCallers(): Promise<IvrAgent[]> {
  const [agents, profiled] = await Promise.all([listIvrAgents(), listPeople()]);
  const byId = new Map(profiled.map((p) => [p.id, p]));
  for (const a of agents) byId.set(a.id, a);
  return [...byId.values()];
}

/** One person with their IVR-CRM profile, or null. */
export async function personById(id: string): Promise<IvrAgent | null> {
  const [p] = await listPeople([id]);
  return p ?? null;
}

/** Whether this is an active hub user (who can sign in). */
export async function isActiveHubUser(userId: string): Promise<boolean> {
  const [r] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.isActive, true), eq(users.status, "approved"))).limit(1);
  return !!r;
}

/** Whether this hub user is an agent now (given IVR-CRM, active). */
export async function isAgentNow(userId: string): Promise<boolean> {
  const [r] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), isIvrAgent(users.id))).limit(1);
  return !!r;
}

/** A hub user offered in "Add an agent". */
export type AgentSuggestion = { id: string; name: string; email: string; smartflo_agent_id: string | null };

/**
 * "Add an agent" typeahead: every active hub user (whether or not they have been given IVR-CRM yet) whose name or email contains `q` (any
 * case), and who is not yet linked to a Smartflo agent. Names that start with `q` come first. At most `limit`.
 */
export async function searchUnlinkedAgents(q: string, limit = 8): Promise<AgentSuggestion[]> {
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const starts = `${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return db
    .select({ id: users.id, name: users.name, email: users.email, smartflo_agent_id: agentProfiles.smartfloAgentId })
    .from(users)
    .leftJoin(agentProfiles, eq(agentProfiles.userId, users.id))
    .where(and(
      eq(users.isActive, true),
      eq(users.status, "approved"),
      sql`(${users.name} ilike ${like} or ${users.email} ilike ${like})`,
      sql`${agentProfiles.smartfloAgentId} is null`,
      sql`not exists (select 1 from ivr_smartflo_agents s where s.mapped_user_id = ${users.id})`,
    ))
    .orderBy(sql`(${users.name} ilike ${starts}) desc`, asc(users.name))
    .limit(limit);
}

/** Names of these hub users, by id. */
export async function namesOf(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Writes part of a person's IVR-CRM profile, making the row on first use. */
export async function saveProfile(userId: string, patch: Partial<{ phone: string | null; softphoneExtension: string | null; smartfloAgentId: string | null }>) {
  await db
    .insert(agentProfiles)
    .values({ userId, ...patch, updatedAt: new Date() })
    .onConflictDoUpdate({ target: agentProfiles.userId, set: { ...patch, updatedAt: new Date() } });
}

/** Clears a Smartflo agent link from whoever holds it (when that agent is linked to someone else). */
export async function clearSmartfloLink(agentId: string, exceptUserId?: string) {
  await db
    .update(agentProfiles)
    .set({ smartfloAgentId: null, updatedAt: new Date() })
    .where(and(eq(agentProfiles.smartfloAgentId, agentId), exceptUserId ? sql`${agentProfiles.userId} <> ${exceptUserId}` : undefined));
}

// ---- Managing agents from Membership Admin → Agents ---------------------------------------------------------------------------
// A Membership admin may add an agent (a new hub account with the Member role and the Membership CRM application, or Membership CRM
// given to an existing account), correct the name and email of an agent whose hub role is Member, and take Membership CRM away. Nothing
// else about the hub: no other role, application or person. Every change is written to the hub's audit log as well.

export class AgentAdminError extends Error {}
type Actor = { id: string; name: string };

/** The Membership CRM application (the agents' tile), or an error when it is missing or switched off. */
async function ivrAgentAppId(): Promise<{ id: string; name: string }> {
  const res = await db.execute(sql`
    select a.id, a.name from apps a join departments d on d.id = a.department_id
    where a.is_active and d.is_active and a.status <> 'unavailable' and a.url ~ ${IVR_USER_URL_PATTERN}
    order by a.created_at limit 1`);
  const app = rowsOf<{ id: string; name: string }>(res)[0];
  if (!app) throw new AgentAdminError("The Membership CRM application is missing or switched off in Administrator → Applications.");
  return app;
}

function checkEmail(email: string) {
  if (!isEmailAllowed(email)) throw new AgentAdminError(`Email must end with ${domainsLabel()}.`);
  if (isEnvAdmin(email)) throw new AgentAdminError("That address is a main admin account, which is set in the environment settings.");
}

export type AddAgentOutcome = { userId: string; created: boolean; delivery: "sent" | "failed" | "manual" | "none"; tempPassword: string | null };

/**
 * Adds an agent by email. No hub account with that email: one is created (role Member, Membership CRM given, a temporary password
 * emailed, to be changed at the first sign-in). An active account already there: it is given Membership CRM, nothing else changes.
 */
export async function addAgentAccount(actor: Actor, input: { name: string; email: string }): Promise<AddAgentOutcome> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  checkEmail(email);
  const app = await ivrAgentAppId();
  const [existing] = await db.select({ id: users.id, name: users.name, isActive: users.isActive, status: users.status }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    if (!existing.isActive || existing.status !== "approved") throw new AgentAdminError(`${existing.name} has a hub account that is not active. Ask the Support Admin to activate it first.`);
    if (await isAgentNow(existing.id)) throw new AgentAdminError(`${existing.name} is already a Membership CRM agent.`);
    await db.insert(userAppAccess).values({ userId: existing.id, appId: app.id, grantedById: actor.id, appRole: "user" }).onConflictDoNothing();
    await writeAudit(actor, [
      { action: "access.change", targetType: "user", targetId: existing.id, targetLabel: existing.name, details: { source: "membership_admin", mode: "add", added: [app.name], removed: [] } },
    ]);
    return { userId: existing.id, created: false, delivery: "none", tempPassword: null };
  }
  const temp = tempPassword();
  const id = await createAccount(actor, {
    name, email, role: "member", branchId: null, teamId: null, managerId: null, designation: null, appIds: [app.id],
    passwordHash: await hashPassword(temp), mustChangePassword: true, inviteTokenHash: hashToken(temp), source: "admin",
  });
  if (!id) throw new AgentAdminError("That email already has an account. Try again.");
  await writeAudit(actor, [
    { action: "user.create", targetType: "user", targetId: id, targetLabel: name, details: { source: "membership_admin", role: "member", credential: "temporary password emailed" } },
    { action: "access.change", targetType: "user", targetId: id, targetLabel: name, details: { source: "create", mode: "add", added: [app.name], removed: [], before: [], after: [app.name] } },
  ]);
  const { delivery, link } = await deliverInvite({ name, email }, temp, { role: "Member", applications: [app.name] });
  return { userId: id, created: true, delivery, tempPassword: link };
}

/** Which of these agents' names and emails a Membership admin may change: those whose hub role is Member (never an admin's account). */
export async function identityEditable(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await db.select({ id: users.id, role: users.role, email: users.email }).from(users).where(inArray(users.id, ids));
  return new Set(rows.filter((r) => r.role === "member" && !isEnvAdmin(r.email)).map((r) => r.id));
}

/** Corrects an agent's name and sign-in email. Only for a Member's account; the email must be free and on an allowed domain. */
export async function updateAgentIdentity(actor: Actor, userId: string, input: { name: string; email: string }) {
  const [u] = await db.select({ name: users.name, email: users.email, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw new AgentAdminError("That person no longer exists.");
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (name === u.name && email === u.email) return;
  if (u.role !== "member" || isEnvAdmin(u.email)) {
    throw new AgentAdminError(`${u.name}'s name and email can only be changed in Administrator → People (their hub role is not Member).`);
  }
  if (email !== u.email) {
    checkEmail(email);
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (taken) throw new AgentAdminError("Another account already uses that email.");
  }
  await db.update(users).set({ name, email }).where(eq(users.id, userId));
  await writeAudit(actor, [
    { action: "user.update", targetType: "user", targetId: userId, targetLabel: name, details: { source: "membership_admin", ...(name !== u.name ? { name: { from: u.name, to: name } } : {}), ...(email !== u.email ? { email: { from: u.email, to: email } } : {}) } },
  ]);
}

/**
 * Takes Membership CRM away from an agent. Their hub account, their other applications, their IVR-CRM profile, calls, notes and members
 * all stay (past calls still show under their name).
 */
export async function removeAgentAccess(actor: Actor, userId: string): Promise<{ name: string }> {
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw new AgentAdminError("That person no longer exists.");
  const ivrApps = await db.select({ id: apps.id, name: apps.name }).from(apps).where(sql`${apps.url} ~ ${IVR_USER_URL_PATTERN}`);
  if (!ivrApps.length) return { name: u.name };
  const gone = await db
    .delete(userAppAccess)
    .where(and(eq(userAppAccess.userId, userId), inArray(userAppAccess.appId, ivrApps.map((a) => a.id))))
    .returning({ appId: userAppAccess.appId });
  if (gone.length) {
    const names = ivrApps.filter((a) => gone.some((g) => g.appId === a.id)).map((a) => a.name);
    await writeAudit(actor, [
      { action: "access.change", targetType: "user", targetId: userId, targetLabel: u.name, details: { source: "membership_admin", mode: "remove", added: [], removed: names } },
    ]);
  }
  return { name: u.name };
}
