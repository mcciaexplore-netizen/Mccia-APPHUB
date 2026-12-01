/**
 * Applications with their own logo picture: the hub's tile shows it instead of the coloured square with an icon. Matched on the address
 * of an application built into the hub (CardApp.path): /attendance and /attendance/admin both show the MCCIA Attendance System logo.
 */
const LOGOS: { prefix: string; src: string }[] = [{ prefix: "/attendance", src: "/icons/attendance-icon.png" }];

export function appLogo(path: string | null | undefined): string | null {
  if (!path) return null;
  return LOGOS.find((l) => path === l.prefix || path.startsWith(`${l.prefix}/`))?.src ?? null;
}

export const ATTENDANCE_LOGO = "/icons/attendance-icon.png";
