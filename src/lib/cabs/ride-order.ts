/**
 * How Cabs Admin's ride tables (Upcoming Rides, All Trips) are ordered and which rides are "expired". Pure (no database, no React), so the pages,
 * the table and the unit tests share one rule.
 *
 * A ride is in one of three tiers:
 *   active   a ride still to happen or happening: pending or assigned with its pickup time still ahead, a ride that leaves "now", or one in progress
 *   history  finished: completed or cancelled
 *   expired  pending or assigned, but its pickup time has passed and nobody started it (shown grey, last)
 * The table lists active rides first (soonest at the top), then history, then expired (the most recent of each first). The toggle turns the order
 * of dates round inside each tier, never the tiers themselves: expired rides stay at the bottom either way.
 */

export type SortDir = "asc" | "desc";
/** The page's ?sort= value: "desc" turns the dates round; anything else (or nothing) is the default. */
export const parseSort = (v: string | undefined): SortDir => (v === "desc" ? "desc" : "asc");

export type RideTier = "active" | "history" | "expired";

type OrderLike = {
  status: string; tripType: string; scheduledFor: string | Date; endsAt?: string | Date | null; createdAt?: string | Date | null;
};
const ms = (d: string | Date) => (d instanceof Date ? d.getTime() : Date.parse(d));

/**
 * Which tier a ride is in. A ride that leaves "as soon as it is approved" has no pickup time to miss, so it is never expired (it needs an admin
 * now, at the top); a multi-day trip is not over until its last day ends, so that, not its first day, is what expires it.
 */
export function rideTier(r: OrderLike, nowMs: number): RideTier {
  if (r.status === "completed" || r.status === "cancelled") return "history";
  if (r.status !== "pending" && r.status !== "assigned") return "active"; // in progress
  if (r.tripType === "now") return "active";
  const over = r.tripType === "multiday" && r.endsAt ? ms(r.endsAt) : ms(r.scheduledFor);
  return over < nowMs ? "expired" : "active";
}

/** Pending or assigned, and the pickup time has passed. */
export const isExpired = (r: OrderLike, nowMs: number) => rideTier(r, nowMs) === "expired";

/**
 * The rides in table order: active (soonest first), then history, then expired (each most recent first). With dir "desc" the dates run the other
 * way inside each tier (active: furthest ahead first; history and expired: oldest first); the tiers keep their places. Rides at the same time keep
 * the order they were booked in. Returns a new array.
 */
export function orderRides<T extends OrderLike>(rides: T[], nowMs: number, dir: SortDir = "asc"): T[] {
  const key = (r: T) => [ms(r.scheduledFor), r.createdAt ? ms(r.createdAt) : 0] as const;
  const up = (a: T, b: T) => { const [x1, x2] = key(a); const [y1, y2] = key(b); return x1 - y1 || x2 - y2; };
  const tiers: Record<RideTier, T[]> = { active: [], history: [], expired: [] };
  for (const r of rides) tiers[rideTier(r, nowMs)].push(r);
  const forward = dir === "asc";
  tiers.active.sort(forward ? up : (a, b) => up(b, a));
  tiers.history.sort(forward ? (a, b) => up(b, a) : up);
  tiers.expired.sort(forward ? (a, b) => up(b, a) : up);
  return [...tiers.active, ...tiers.history, ...tiers.expired];
}

/** A page address with these query values (empty ones left out): the filter form, Clear and the sort toggle all build theirs with it. */
export function listHref(path: string, values: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** The first value of a query parameter (Next gives one value or a list). */
export const firstParam = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] : v) ?? "";
/** A day box's value ("YYYY-MM-DD"), or "" for anything else. */
export const dayParam = (v: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00+05:30`)) ? v : "");
