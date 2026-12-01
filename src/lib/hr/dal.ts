import "server-only";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/permissions";
import type { User } from "@/db/schema";
import { SELF_SECTIONS } from "./fields";

/**
 * Who may see and change HR profiles (/hr-admin):
 *   HR Admin (hub role hr_admin)                      every profile, every tab; edits; sees identity and bank numbers unmasked
 *   Super Admin and Support Admin (super_admin, head_admin)   every profile, every tab, read only, numbers masked
 *   anyone else                                       their own profile only: Personal (which they may edit), Employment, Attendance
 *                                                     and Leave (read only). Anyone else's profile sends them home.
 *
 * Feature flag: HR_PROFILES_ENABLED=true (after scripts/apply-0058-hr-profiles.sql). Off, every page and route answers 404.
 */

export const hrEnabled = () => (process.env.HR_PROFILES_ENABLED ?? "").trim().toLowerCase() === "true";

export type HrViewer = { id: string; name: string; role: User["role"]; canEdit: boolean; canViewAll: boolean; canReveal: boolean };

const viewerOf = (u: User): HrViewer => ({
  id: u.id,
  name: u.name,
  role: u.role,
  canEdit: u.role === "hr_admin",
  canViewAll: u.role === "hr_admin" || u.role === "super_admin" || u.role === "head_admin",
  canReveal: u.role === "hr_admin",
});

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
/** A problem the person can fix (shown as is). */
export class HrError extends Error {}

/** Pages: the employee list. Someone who may only see their own profile is taken there. */
export async function requireHrViewer(): Promise<HrViewer> {
  if (!hrEnabled()) notFound();
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.mustChangePassword) redirect("/change-password");
  const v = viewerOf(u);
  if (!v.canViewAll) redirect(`/hr-admin/employees/${u.id}`);
  return v;
}

/** Pages: one profile. `self` = looking at their own profile without HR rights (some tabs are hidden). */
export async function requireProfile(employeeId: string): Promise<{ viewer: HrViewer; self: boolean }> {
  if (!hrEnabled()) notFound();
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.mustChangePassword) redirect("/change-password");
  const v = viewerOf(u);
  if (v.canViewAll) return { viewer: v, self: false };
  if (u.id !== employeeId) redirect("/");
  return { viewer: v, self: true };
}

/**
 * Routes: may this person read (or, with `write`, change) this section of this profile? Throws an HttpError if not. A person may change
 * only the Personal section of their own profile (and only their own fields of it: api.ts).
 */
export async function assertProfile(employeeId: string, section: string, write: boolean): Promise<HrViewer> {
  if (!hrEnabled()) throw new HttpError(404, "Not found");
  const u = await getCurrentUser();
  if (!u) throw new HttpError(401, "Please sign in again.");
  if (u.mustChangePassword) throw new HttpError(403, "Choose your own password first.");
  const v = viewerOf(u);
  if (v.canViewAll) {
    if (write && !v.canEdit) throw new HttpError(403, "Only the HR Admin can change HR profiles.");
    return v;
  }
  if (u.id !== employeeId || !SELF_SECTIONS.includes(section)) throw new HttpError(403, "You can only see your own profile.");
  if (write && section !== "personal") throw new HttpError(403, "HR fills this in. Ask the HR Admin to change it.");
  return v;
}

export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
