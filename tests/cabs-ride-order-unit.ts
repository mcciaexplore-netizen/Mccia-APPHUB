/**
 * Cabs Admin's ride tables: which rides are expired, and the order of Upcoming Rides and All Trips (src/lib/cabs/ride-order.ts).
 * Run as part of `npm run test:unit` (tests/unit.ts calls cabsRideOrderUnit()).
 */
import { readFileSync } from "node:fs";
import { busyText, forceMessage, spanText, type BusySpan } from "../src/lib/cabs/busy";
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

  // Who is busy: what the drop-downs say, and the warning before an admin forces it (src/lib/cabs/busy.ts)
  const ist = (iso: string) => new Date(Date.parse(iso) - 5.5 * 3600_000).toISOString(); // an India time written as if it were UTC -> the instant
  const trip: BusySpan = { rideId: "t", who: "Prashant", start: ist("2026-11-28T08:00:00.000Z"), end: ist("2026-12-01T23:59:59.999Z"), status: "assigned" };
  const single: BusySpan = { rideId: "s", who: "Meera", start: ist("2026-11-30T10:00:00.000Z"), end: ist("2026-11-30T10:00:00.000Z"), status: "assigned" };
  const dayLong: BusySpan = { rideId: "d", who: "Ravi", start: ist("2026-11-28T08:00:00.000Z"), end: ist("2026-11-29T08:00:00.000Z"), status: "assigned" };
  eq("cabs busy: a multi-day trip is busy over its days (\"28 Nov–1 Dec\"), a single ride at its time, a trip with no last day for the day it is taken as",
    [spanText(trip, NOW), spanText(single, NOW), spanText(dayLong, NOW)], ["28 Nov–1 Dec", "30 Nov, 10:00 AM", "28 Nov–29 Nov"]);
  eq("cabs busy: a span in another year says the year", spanText({ start: ist("2025-11-28T08:00:00.000Z"), end: ist("2025-12-01T23:59:59.999Z") }, NOW), "28 Nov 2025–1 Dec 2025");
  eq("cabs busy: the drop-down says \"Busy 28 Nov–1 Dec\"; with more rides, the first and how many more; nothing busy says nothing",
    [busyText([trip], NOW), busyText([single], NOW), busyText([trip, single, dayLong], NOW), busyText([], NOW), busyText(undefined, NOW)],
    ["Busy 28 Nov–1 Dec", "Busy 30 Nov, 10:00 AM", "Busy 28 Nov–1 Dec +2 more", "", ""]);
  eq("cabs busy: the force warning names the other ride; it covers the vehicle, the driver or both; nothing busy has none",
    [forceMessage({ vehicle: [trip] }, NOW), forceMessage({ driver: [single] }, NOW), forceMessage({ vehicle: [trip], driver: [single] }, NOW), forceMessage({}, NOW), forceMessage({ vehicle: [], driver: [] }, NOW)],
    ["This vehicle is already assigned to another ride (Prashant, 28 Nov–1 Dec). Force assign anyway?", "This driver already has another ride (Meera, 30 Nov, 10:00 AM). Force assign anyway?",
      "This vehicle is already assigned to another ride (Prashant, 28 Nov–1 Dec). This driver already has another ride (Meera, 30 Nov, 10:00 AM). Force assign anyway?", null, null]);

  // The table's colours (src/app/globals.css): all variables, no literals, nothing a phone without color-mix() would drop
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const from = css.indexOf("/* Cabs Admin's ride tables (Upcoming Rides");
  const dd = css.indexOf("  .ride-dl dd {");
  const ddEnd = css.indexOf("\n", dd);
  const forced = css.slice(ddEnd, css.indexOf("\n  }\n", css.indexOf("@media (forced-colors: active)", ddEnd)) + 5);
  const normal = css.slice(from, ddEnd);
  const values = (src: string) => [...src.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)].map((m) => m[2].replace(/var\([^)]*\)/g, " ").trim());
  const literal = (v: string) => /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(|\b(?:white|black|gray|grey|red|green|blue|orange|yellow|purple|silver)\b/i.test(v);
  eq("cabs colours: the table's rules write no colour into a rule: no hex, rgb(), hsl(), color-mix() or colour names, only variables",
    [from > 0, dd > from, values(normal).length > 40, values(normal).filter(literal)], [true, true, true, []]);
  eq("cabs colours: high-contrast mode uses the system's own colours only (GrayText, Highlight, CanvasText, ButtonText)",
    [forced.includes("GrayText"), forced.includes("Highlight"), values(forced).filter(literal)], [true, true, []]);
  eq("cabs colours: the names the table's colours are written with are each a hub token",
    ["--text-primary: var(--c-text)", "--text-secondary: var(--c-muted)", "--text-muted: var(--c-subtle)", "--text-danger: var(--c-red)", "--surface-1: var(--c-white)", "--surface-0: var(--c-row-open)", "--bg-neutral: var(--c-alt)"].map((d) => normal.includes(d)),
    Array(7).fill(true));
  eq("cabs colours: the row shades are tokens with a light and a dark value", ["--c-row-hover", "--c-row-open"].map((t) => css.split(`${t}:`).length - 1), [2, 2]);
  eq("cabs colours: an expired ride's date is struck through in the text colour, the Expired badge is neutral, Reject uses the danger colour",
    [/\.ride-expired \.ride-when \{[^}]*text-decoration-color: currentColor/.test(normal), /\.ride-expired-badge \{[^}]*background: var\(--bg-neutral\)[^}]*color: var\(--text-secondary\)/.test(normal), /\.ride-act-reject \{ color: var\(--text-danger\); \}/.test(normal)], [true, true, true]);
}
