/**
 * Who is busy when: the pure side of the vehicle and driver availability checks (the query is lib/cabs/bookings.ts, rideBusy; no server-only
 * imports here, so the pages, the drop-downs and the unit tests share it). A driver or vehicle is busy for a ride when they have another assigned or
 * running ride that overlaps it, with 2 hours either side; a multi-day trip overlaps for all its days.
 */
import { dayText, dayTime } from "./ride-format";

/** One other ride a driver or vehicle is already on: who booked it, when it starts and when it ends (ISO text, the end of a multi-day trip's last day). */
export type BusySpan = { rideId: string; who: string; start: string; end: string; status: string };
/** For one ride: the drivers and the vehicles (by id) with another ride that overlaps it, and which. */
export type RideBusy = { drivers: Record<string, BusySpan[]>; vehicles: Record<string, BusySpan[]> };
export const NO_BUSY: RideBusy = { drivers: {}, vehicles: {} };

const istDay = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10);

/** When one span is: "28 Nov–1 Dec" for a trip over several days, "30 Nov, 10:00 AM" for a single ride. */
export function spanText(s: Pick<BusySpan, "start" | "end">, nowMs?: number): string {
  return istDay(s.start) === istDay(s.end) ? dayTime(s.start, nowMs) : `${dayText(s.start, nowMs)}–${dayText(s.end, nowMs)}`;
}

/** What the drop-down says about a busy driver or vehicle: "Busy 28 Nov–1 Dec" (the first ride, "+1 more" for each other one); "" for none. */
export function busyText(spans: BusySpan[] | undefined, nowMs?: number): string {
  if (!spans || spans.length === 0) return "";
  return `Busy ${spanText(spans[0], nowMs)}${spans.length > 1 ? ` +${spans.length - 1} more` : ""}`;
}

const rides = (spans: BusySpan[], nowMs?: number) => spans.map((s) => `${s.who}, ${spanText(s, nowMs)}`).join("; ");

/** The warning before an admin forces an assignment onto a driver or vehicle that is busy, or null when neither is. */
export function forceMessage(w: { driver?: BusySpan[]; vehicle?: BusySpan[] }, nowMs?: number): string | null {
  const parts: string[] = [];
  if (w.vehicle?.length) parts.push(`This vehicle is already assigned to another ride (${rides(w.vehicle, nowMs)}).`);
  if (w.driver?.length) parts.push(`This driver already has another ride (${rides(w.driver, nowMs)}).`);
  return parts.length ? `${parts.join(" ")} Force assign anyway?` : null;
}
