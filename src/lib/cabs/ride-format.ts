/**
 * The short texts of the Cabs Admin ride tables (Upcoming Rides and All Trips): "25 Nov, 10:00 AM", "MCCIA SB Road Office → Pune Airport", the
 * return day of a multi-day trip. Pure (no database, no React), so the unit tests and the browser share them. Times are India time.
 */

const IST = "Asia/Kolkata";
const dayFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: IST });
const yearFmt = new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: IST });
const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST });

/** "25 Nov", and "25 Nov 2025" when that is not the year of `nowMs` (the All Trips history reaches back over years). */
export function dayText(iso: string | Date, nowMs: number = Date.now()): string {
  const d = new Date(iso);
  const day = dayFmt.format(d);
  const year = yearFmt.format(d);
  return year === yearFmt.format(new Date(nowMs)) ? day : `${day} ${year}`;
}

/** "10:00 AM" (capitals, a plain space: the browser's own text puts a narrow no-break space, or lower case, there). */
export function timeText(iso: string | Date): string {
  return timeFmt.format(new Date(iso)).replace(/\s*(am|pm)$/i, (_, m: string) => ` ${m.toUpperCase()}`);
}

/** "25 Nov, 10:00 AM". */
export const dayTime = (iso: string | Date, nowMs?: number) => `${dayText(iso, nowMs)}, ${timeText(iso)}`;

/** What a ride row needs to say when it is. */
type WhenLike = { tripType: "now" | "scheduled" | "multiday"; scheduledFor: string; endsAt: string | null; createdAt: string };

/** The Date & Time cell: a time, or "ASAP" for a ride that leaves as soon as it is approved (with when it was asked). */
export function whenCell(r: WhenLike, nowMs?: number): { main: string; sub: string | null } {
  if (r.tripType === "now") return { main: "ASAP", sub: `asked ${dayTime(r.createdAt, nowMs)}` };
  return { main: dayTime(r.scheduledFor, nowMs), sub: null };
}

/**
 * The Return cell: a multi-day trip's last day (a day, not a time: the trip runs to the end of it), else null (one way: the table shows "—").
 * There is no separate return journey in a booking; the nearest thing is a multi-day trip.
 */
export function returnText(r: Pick<WhenLike, "tripType" | "endsAt">, nowMs?: number): string | null {
  return r.tripType === "multiday" && r.endsAt ? dayText(r.endsAt, nowMs) : null;
}

/**
 * The name of a place, short: the first part of an address ("MCCIA SB Road Office, 403 - A, Senapati Bapat Rd, Pune…" → "MCCIA SB Road Office").
 * A first part too short to mean anything on its own ("12", "403-A") takes the next one with it. Cut at `max` letters with "…".
 */
export function shortPlace(text: string, max = 26): string {
  const parts = text.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return text.trim();
  let s = parts[0];
  for (let i = 1; s.length < 8 && i < parts.length; i++) s += `, ${parts[i]}`;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

type RouteLike = { pickup: string; dropoff: string; stops: { text: string }[] };

/**
 * The Location cell: "MCCIA SB Road Office → Pune Airport"; with stops between, "MCCIA SB Road Office → … (3 stops)". `full` is every place, in
 * order and in full, for the cell's tooltip.
 */
export function routeText(r: RouteLike): { short: string; full: string } {
  const n = r.stops.length;
  const full = [r.pickup, ...r.stops.map((s) => s.text), r.dropoff].join(" → ");
  const short = n === 0 ? `${shortPlace(r.pickup)} → ${shortPlace(r.dropoff)}` : `${shortPlace(r.pickup)} → … (${n} ${n === 1 ? "stop" : "stops"})`;
  return { short, full };
}

/** How long a request has been waiting for a driver, from when it was booked: "25 min", "3 h 5 min", "3 days". */
export function waitingText(createdAt: string | Date, nowMs: number): string {
  const m = Math.max(0, Math.round((nowMs - new Date(createdAt).getTime()) / 60_000));
  if (m < 60) return `${m} min`;
  if (m < 2880) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return `${Math.floor(m / 1440)} days`;
}
