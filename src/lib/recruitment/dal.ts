import "server-only";
import { notFound, redirect } from "next/navigation";
import { sql, type SQL } from "drizzle-orm";
import { logError } from "@/lib/log-error";
import { recEnabled } from "./flags";
import { needsOwnPassword, resolveAccess, type RecUser } from "./host-adapter";

/**
 * Role protection for Recruitment. Pages use require*(), which redirect; server actions and route handlers use assert*(), which throw an
 * HttpError. Off (REC_ENABLED unset) looks like a page that does not exist; not signed in goes to the hub's sign-in.
 *   staff:      every signed-in hub user (the jobs board, applying, their own applications)
 *   recruiter:  someone who recruits for at least one department (department recruiters and global ones)
 *   global:     global recruiters only (Settings, cross-department figures)
 * A recruiter's queries are limited to their departments with inDepartments().
 */

export type SessionUser = RecUser & { recruiter: boolean };
type Section = "staff" | "recruiter" | "global";

const withFlags = (u: RecUser): SessionUser => ({ ...u, recruiter: u.global || u.departmentIds.length > 0 });

async function page(section: Section): Promise<SessionUser> {
  if (!recEnabled()) notFound();
  const a = await resolveAccess();
  if (a.status === "anonymous") redirect("/login");
  if (await needsOwnPassword()) redirect("/change-password");
  const u = withFlags(a.user);
  if (section === "recruiter" && !u.recruiter) redirect("/recruitment");
  if (section === "global" && !u.global) redirect(u.recruiter ? "/recruitment/admin" : "/recruitment");
  return u;
}

export const requireStaff = () => page("staff");
export const requireRecruiter = () => page("recruiter");
export const requireGlobal = () => page("global");

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** A refusal with a message that is safe to show. */
export class RecError extends Error {}

async function assert(section: Section): Promise<SessionUser> {
  if (!recEnabled()) throw new HttpError(404, "Not found");
  const a = await resolveAccess();
  if (a.status === "anonymous") throw new HttpError(401, "Please sign in again.");
  if (await needsOwnPassword()) throw new HttpError(403, "Choose your own password first: you are still using the temporary one.");
  const u = withFlags(a.user);
  if (section === "recruiter" && !u.recruiter) throw new HttpError(403, "Recruiters only.");
  if (section === "global" && !u.global) throw new HttpError(403, "Global recruiters only.");
  return u;
}

export const assertStaff = () => assert("staff");
export const assertRecruiter = () => assert("recruiter");
export const assertGlobal = () => assert("global");

/** That this recruiter may act on something in this department. */
export function checkDepartment(u: SessionUser, departmentId: string | null | undefined): void {
  if (!departmentId || (!u.global && !u.departmentIds.includes(departmentId))) throw new HttpError(403, "That is not one of your departments.");
}

/** SQL: `column` is one of the recruiter's departments (always true for a global recruiter). */
export function inDepartments(u: SessionUser, column: SQL): SQL {
  if (u.global) return sql`true`;
  if (!u.departmentIds.length) return sql`false`;
  return sql`${column} in (${sql.join(u.departmentIds.map((d) => sql`${d}::uuid`), sql`, `)})`;
}

/** For server actions: what the page gets back. */
export type ActionResult<T = void> = { ok: true; data: T; message?: string } | { ok: false; error: string };

/** Runs an action body, turning a thrown error into a message the page can show. Unknown errors are logged, not shown. */
export async function run<T>(fn: () => Promise<T>, message?: string): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn(), message };
  } catch (e) {
    if (e instanceof HttpError || e instanceof RecError) return { ok: false, error: e.message };
    if (e && typeof e === "object" && "issues" in e && Array.isArray((e as { issues: unknown[] }).issues)) {
      const first = (e as { issues: { message?: string }[] }).issues[0];
      return { ok: false, error: first?.message ?? "Check the form." };
    }
    logError("[recruitment] action failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
