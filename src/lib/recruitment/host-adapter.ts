import "server-only";
import { cache } from "react";
import { and, asc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, rowsOf } from "./db";
import { users, type User } from "@/db/schema";
import { getCurrentUser as hostCurrentUser } from "@/lib/permissions";
import { notifyUsers } from "@/lib/notifications";
import { sendMail as hostSendMail, type MailAttachment, type MailResult } from "@/lib/mail";
import { renderEmail, type EmailButton } from "./email-layout";
import { siteUrl as hostSiteUrl } from "@/lib/site-url";

/**
 * The only file in the Recruitment module that knows about the host: its session, its users, notifications, email and address. Everything
 * else asks here, the same way DesignDesk and IVR-CRM do.
 */

/** Hub roles with full access to every department (HR Admin, and the Support Admin and Super Admin). Everyone else needs a department. */
export const GLOBAL_HUB_ROLES: readonly User["role"][] = ["head_admin", "super_admin", "hr_admin"];

export type RecUser = {
  id: string; name: string; email: string; phone: string | null; hubRole: User["role"]; designation: string | null;
  /** HR Admin (or Support / Super Admin): every department, and Settings. */
  global: boolean;
  /** The departments they may see: every active one when global, else the ones they manage (Recruitment → Settings). */
  departmentIds: string[];
};
export type Access = { status: "anonymous" } | { status: "ok"; user: RecUser };
export type Person = { id: string; name: string; email: string };

/**
 * Who is asking, and which departments they may see. Any signed-in hub user is "ok"; only HR Admin (and the Support / Super Admin) and
 * department managers have departments, and only they may open Recruitment (dal.ts).
 */
export const resolveAccess = cache(async (): Promise<Access> => {
  const host = await hostCurrentUser();
  if (!host) return { status: "anonymous" };
  const global = GLOBAL_HUB_ROLES.includes(host.role);
  const departmentIds = global
    ? rowsOf<{ id: string }>(await db.execute(sql`select id from rec_departments where is_active`)).map((r) => r.id)
    : rowsOf<{ id: string }>(await db.execute(sql`
        select a.department_id as id from rec_dept_admins a join rec_departments d on d.id = a.department_id where a.user_id = ${host.id} and d.is_active`)).map((r) => r.id);
  return {
    status: "ok",
    user: { id: host.id, name: host.name, email: host.email, phone: host.phone ?? null, hubRole: host.role, designation: host.designation ?? null, global, departmentIds },
  };
});

/** Whether the person is still on the temporary password they were emailed. */
export const needsOwnPassword = async () => !!(await hostCurrentUser())?.mustChangePassword;

/** Active hub users whose name or email contains `q`: the interviewer and recruiter pickers. At most `limit`. */
export async function searchPeople(q: string, limit = 10): Promise<Person[]> {
  const like = `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(and(eq(users.isActive, true), eq(users.status, "approved"), or(ilike(users.name, like), ilike(users.email, like))))
    .orderBy(asc(users.name))
    .limit(limit);
}

/** These hub users (active or not), by id. */
export async function peopleByIds(ids: (string | null | undefined)[]): Promise<Map<string, Person>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return new Map();
  const rows = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, want));
  return new Map(rows.map((r) => [r.id, r]));
}

/** Whether this is an active hub user (an interviewer, a recruiter). */
export async function activePerson(id: string): Promise<Person | null> {
  const [p] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(and(eq(users.id, id), eq(users.isActive, true), eq(users.status, "approved"))).limit(1);
  return p ?? null;
}

/** The hub users who hear about a department's hiring: its department managers, and the HR Admin. With none of either, the Support Admin. */
export async function recruitersFor(departmentId: string): Promise<Person[]> {
  const managers = rowsOf<Person>(await db.execute(sql`
    select distinct u.id, u.name, u.email from rec_dept_admins a join users u on u.id = a.user_id
    where a.department_id = ${departmentId} and u.is_active and u.status = 'approved'`));
  const byId = new Map([...managers, ...(await hrAdmins())].map((p) => [p.id, p]));
  return [...byId.values()];
}

/** The hub's HR Admin and Support Admins. */
export async function hrAdmins(): Promise<Person[]> {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(and(inArray(users.role, ["hr_admin", "head_admin"]), eq(users.isActive, true), eq(users.status, "approved")));
}

/** The hub bell. Never throws. `link` is a page of this site. */
export async function notify(notices: { userId: string; title: string; body?: string; link?: string; key: string }[]): Promise<void> {
  if (!notices.length) return;
  try {
    await notifyUsers(notices.map((n) => ({ userId: n.userId, kind: "recruitment", title: n.title, body: n.body ?? null, link: n.link ?? null, dedupeKey: `rec:${n.key}` })));
  } catch {
    // a missed bell never fails the action
  }
}

/** Where replies to Recruitment's emails go: REC_MAIL_REPLY_TO (changeable in Vercel), default aistudio@mcciapune.com. */
export const replyToAddress = () => (process.env.REC_MAIL_REPLY_TO ?? "").trim() || "aistudio@mcciapune.com";

/** The address the emails come from (SMTP_FROM without a display name): the calendar invitations' organizer. Null when email is not set up. */
export const senderAddress = (): string | null => {
  const from = (process.env.SMTP_FROM ?? "").trim();
  return (/<([^>]+)>/.exec(from)?.[1] ?? from).trim() || null;
};

/**
 * Email through the hub's SMTP settings, from SMTP_FROM with replies to replyToAddress(), in MCCIA's layout (logo, message, footer) with
 * a plain-text version. `text` is written as in the templates (email-layout.ts). Never throws.
 */
export async function sendMail(to: string, subject: string, text: string, opts: { button?: EmailButton | null; buttons?: Record<string, EmailButton | null>; attachments?: MailAttachment[] } = {}): Promise<MailResult> {
  const base = siteUrl();
  const { html, text: plain } = renderEmail(text, { logoUrl: base ? `${base}/mccia-logo.png` : null, button: opts.button, buttons: opts.buttons });
  try {
    return await hostSendMail(to, subject, html, { text: plain, replyTo: replyToAddress(), attachments: opts.attachments });
  } catch {
    return "failed";
  }
}

/** This site's address, for links in emails; empty when it is not set. */
export const siteUrl = () => {
  try {
    return hostSiteUrl();
  } catch {
    return "";
  }
};
