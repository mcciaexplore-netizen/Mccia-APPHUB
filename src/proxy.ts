import { NextResponse, type NextRequest } from "next/server";
import { isAdminPath } from "@/lib/admin-paths";
import { ADMIN_COOKIE, ADMIN_IDLE, SESSION_COOKIE, cookieOptions, sign, verify } from "@/lib/session";

/**
 * The gate in front of the whole site. It only reads signed cookies (no database), so it is fast:
 *   - nobody gets past /login without a valid sign-in;
 *   - /administrator needs a recent password check on top of that, kept alive while it is in use;
 *   - loading any page outside /administrator (a full page load) locks it again; moving around inside the app is handled by
 *     the page frame (HubShell), which calls lockAdmin() when you really leave Administrator (background prefetches must not count).
 * Every server action and page still checks for itself (src/lib/permissions.ts); this is the first line, not the only one.
 *
 * Cab Booking's drivers can sign in to Cabs Driver with their phone instead of a hub account (src/lib/cabs/driver-session.ts). Without a
 * hub sign-in, only the driver pages and the few routes the driver app calls go through (DRIVER_PATH), and each of those checks the
 * driver's own sign-in itself, sending anyone without one to /cabs/driver-login. Someone signed in to the hub is handled as before.
 *
 * DesignDesk's review and tracking links (/review/<token>, /track/<token>, and the review's file under /api/design/public/) work without a
 * hub sign-in: the token in the address is the key, and each page checks it itself (src/lib/design/tokens.ts).
 */
// Recruitment's public application form (/apply/<token>), a candidate's offer page (/offer/<token>) and its letter, and an interview's
// "Add to Calendar" file: the token is the key,
// and each checks it itself (src/lib/recruitment/forms.ts, offers.ts).
const REC_PUBLIC_PATH = /^\/(?:apply\/[A-Za-z0-9_-]{16,64}|offer\/[A-Za-z0-9_-]{16,64}|api\/recruitment\/offer\/[A-Za-z0-9_-]{16,64}\/letter|api\/recruitment\/interview\/[A-Za-z0-9_-]{16,64}\/ics)$/;
const DESIGN_PUBLIC_PATH = /^\/(?:review\/[A-Za-z0-9_-]{20,100}|track\/[A-Za-z0-9.-]{6,80}|api\/design\/public\/review\/[A-Za-z0-9_-]{20,100}\/file)$/;
const DRIVER_PATH = /^\/(?:cabs\/driver(?:\/.*)?|cabs\/driver-login|api\/cabs\/(?:driver-access|driver-login|driver-logout|driver-me|driver\/availability|driver\/rides|location|rides\/[^/]+\/(?:otp\/verify|start|complete)))$/;

export function proxy(req: NextRequest) {
  const { pathname, search, protocol } = req.nextUrl;
  const secure = protocol === "https:";
  const to = (path: string) => NextResponse.redirect(new URL(path, req.url));
  const here = encodeURIComponent(pathname + search);

  // The sign-in page sends signed-in people on by itself. /set-password is where a new person opens their one-time link, before they have a password.
  // /forgot-password and /reset-password are "Forgot password?": for people who cannot sign in (the emailed link's secret is the key).
  if (pathname === "/login" || pathname === "/set-password" || pathname === "/forgot-password" || pathname === "/reset-password") return NextResponse.next();

  const session = verify(req.cookies.get(SESSION_COOKIE)?.value, "session");
  if (!session) return DRIVER_PATH.test(pathname) || DESIGN_PUBLIC_PATH.test(pathname) || REC_PUBLIC_PATH.test(pathname) ? NextResponse.next() : to(`/login?next=${here}`);

  const unlock = verify(req.cookies.get(ADMIN_COOKIE)?.value, "admin");
  const unlocked = !!unlock && unlock.u === session.u;
  const inAdmin = isAdminPath(pathname); // Administrator, and the Approval System's admin pages

  if (inAdmin) {
    if (!unlocked) return to(`/unlock?next=${here}`);
    const res = NextResponse.next();
    res.cookies.set(ADMIN_COOKIE, sign(session.u, "", "admin", ADMIN_IDLE), cookieOptions(undefined, secure)); // idle timer restarts; a session cookie, so closing the browser locks it
    return res;
  }

  // A real page load (typing an address, a bookmark, a reload) outside Administrator locks it. The router's background fetches are not page loads.
  const res = NextResponse.next();
  if (req.cookies.has(ADMIN_COOKIE) && req.headers.get("sec-fetch-dest") === "document" && pathname !== "/unlock") res.cookies.delete(ADMIN_COOKIE);
  return res;
}

// Attendance's and Cabs Driver's app manifests (/attendance/manifest.json, /cabs/driver/manifest.json) are fetched by browsers without
// cookies; they hold nothing private.
// /api/cron/ is called by Vercel Cron, which has no sign-in: that route checks CRON_SECRET itself. /api/ping (the keep-warm ping, also
// Vercel Cron) is open to anyone and answers only "ok" and the time. /api/ivr/webhooks/ is where Tata Smartflo posts IVR-CRM's call
// events; Smartflo cannot sign in, so the route checks the secret in its own address itself (and answers 404 to anything else).
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|attendance/manifest\\.json$|cabs/driver/manifest\\.json$|api/cron/|api/ivr/webhooks/|api/ping$|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map|txt|woff2?)$).*)"],
};
