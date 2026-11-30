/**
 * Cabs Admin's ride tables: which rides are expired, and the order of Upcoming Rides and All Trips (src/lib/cabs/ride-order.ts).
 * Run as part of `npm run test:unit` (tests/unit.ts calls cabsRideOrderUnit()).
 */
import { dayParam, firstParam, isExpired, listHref, orderRides, parseSort, rideTier } from "../src/lib/cabs/ride-order";

type Eq = (name: string, got: unknown, want: unknown) => void;

const NOW = Date.parse("2026-12-10T06:30:00.000Z"); // 10 Dec 2026, noon in India
const at = (days: number, hours = 0) => new Date(NOW + days * 86_400_000 + hours * 3_600_000).toISOString();
type R = { id: string; status: string; tripType: string; scheduledFor: string; endsAt: string | null; createdAt: string };
const ride = (id: string, status: string, scheduledFor: string, o: Partial<R> = {}): R => ({ id, status, tripType: "scheduled", scheduledFor, endsAt: null, createdAt: at(-30), ...o });
const ids = (rs: { id: string }[]) => rs.map((r) => r.id).join(" ");

export function cabsRideOrderUnit(eq: Eq): void {
  // Which tier
  eq("cabs order: a pending or assigned ride still to come is active; one whose pickup time has passed is expired",
    [rideTier(ride("a", "pending", at(1)), NOW), rideTier(ride("b", "assigned", at(0, 2)), NOW), rideTier(ride("c", "pending", at(0, -1)), NOW), rideTier(ride("d", "assigned", at(-3)), NOW)],
    ["active", "active", "expired", "expired"]);
  eq("cabs order: the pickup minute itself is not yet expired; a minute later it is", [isExpired(ride("a", "assigned", new Date(NOW).toISOString()), NOW), isExpired(ride("a", "assigned", new Date(NOW - 60_000).toISOString()), NOW)], [false, true]);
  eq("cabs order: completed and cancelled rides are history whatever their date, never expired (a ride in progress is active)",
    [rideTier(ride("a", "completed", at(-5)), NOW), rideTier(ride("b", "cancelled", at(-5)), NOW), rideTier(ride("c", "cancelled", at(5)), NOW), rideTier(ride("d", "in_progress", at(-1)), NOW)],
    ["history", "history", "history", "active"]);
  eq("cabs order: a ride that leaves as soon as it is approved has no pickup time to miss, so it is never expired", rideTier(ride("a", "pending", at(-2), { tripType: "now" }), NOW), "active");
  eq("cabs order: a multi-day trip expires when its last day ends, not when its first day passes",
    [rideTier(ride("a", "assigned", at(-1), { tripType: "multiday", endsAt: at(2) }), NOW), rideTier(ride("b", "assigned", at(-5), { tripType: "multiday", endsAt: at(-1) }), NOW)], ["active", "expired"]);

  // The order
  const mix = [
    ride("past-done", "completed", at(-2)), ride("expired-new", "pending", at(-1)), ride("soon", "assigned", at(1)), ride("expired-old", "assigned", at(-9)),
    ride("later", "pending", at(6)), ride("cancelled-old", "cancelled", at(-7)), ride("live", "in_progress", at(0, -1)), ride("tomorrow-pm", "pending", at(1, 5)),
  ];
  eq("cabs order: active rides first, soonest at the top; then finished ones; expired ones last, each most recent first",
    ids(orderRides(mix, NOW)), "live soon tomorrow-pm later past-done cancelled-old expired-new expired-old");
  eq("cabs order: the toggle turns the dates round inside each group; the groups keep their places (expired still last)",
    ids(orderRides(mix, NOW, "desc")), "later tomorrow-pm soon live cancelled-old past-done expired-old expired-new");
  eq("cabs order: an expired ride is below every active one in both directions",
    [orderRides(mix, NOW, "asc"), orderRides(mix, NOW, "desc")].map((o) => Math.min(...o.map((r, i) => (isExpired(r, NOW) ? i : 99))) > Math.max(...o.map((r, i) => (rideTier(r, NOW) === "active" ? i : -1)))), [true, true]);
  const before = ids(mix);
  orderRides(mix, NOW, "desc");
  eq("cabs order: ordering returns a new list and leaves the one it was given as it was", ids(mix), before);
  eq("cabs order: rides at the same time keep the order they were booked in",
    ids(orderRides([ride("second", "assigned", at(1), { createdAt: at(-1) }), ride("first", "assigned", at(1), { createdAt: at(-2) })], NOW)), "first second");
  eq("cabs order: dates may be Date objects (the pages sort what the database gave) as well as text",
    ids(orderRides([{ id: "b", status: "assigned", tripType: "scheduled", scheduledFor: new Date(NOW + 2 * 86_400_000), endsAt: null }, { id: "a", status: "assigned", tripType: "scheduled", scheduledFor: new Date(NOW + 86_400_000), endsAt: null }], NOW)), "a b");
  eq("cabs order: nothing gives nothing", orderRides([], NOW), []);

  // The page's query values
  eq("cabs list: only sort=desc turns the dates round", [parseSort("desc"), parseSort("asc"), parseSort(undefined), parseSort("DESC"), parseSort("x")], ["desc", "asc", "asc", "asc", "asc"]);
  eq("cabs list: a day box's value must be a real day", [dayParam("2026-12-10"), dayParam("2026-13-45"), dayParam("10/12/2026"), dayParam(""), dayParam("2026-12-10; drop")], ["2026-12-10", "", "", "", ""]);
  eq("cabs list: a query parameter given twice counts once; none is empty", [firstParam(["a", "b"]), firstParam("a"), firstParam(undefined), firstParam([])], ["a", "a", "", ""]);
  eq("cabs list: an address keeps the filled-in values and leaves the empty ones out",
    [listHref("/cabs/admin/trips", { from: "2026-12-01", to: "", sort: "desc" }), listHref("/cabs/admin/trips", { from: "", sort: undefined }), listHref("/p", { status: "pending", driver: "a b&c" })],
    ["/cabs/admin/trips?from=2026-12-01&sort=desc", "/cabs/admin/trips", "/p?status=pending&driver=a+b%26c"]);
}
