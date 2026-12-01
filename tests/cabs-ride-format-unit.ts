/**
 * The short texts of Cabs Admin's ride tables (src/lib/cabs/ride-format.ts): the date and time, the Location cell, the Return cell.
 * Run as part of `npm run test:unit` (tests/unit.ts calls cabsRideFormatUnit()).
 */
import { dayText, dayTime, returnText, routeText, shortPlace, timeText, waitingText, whenCell } from "../src/lib/cabs/ride-format";

type Eq = (name: string, got: unknown, want: unknown) => void;

// 25 Nov 2026, 10:00 in India (04:30 UTC) and a "now" of 1 Nov 2026.
const TEN_AM = "2026-11-25T04:30:00.000Z";
const NOW = Date.parse("2026-11-01T06:00:00.000Z");

export function cabsRideFormatUnit(eq: Eq): void {
  eq("cabs table: a ride's date and time reads \"25 Nov, 10:00 AM\" (India time)", dayTime(TEN_AM, NOW), "25 Nov, 10:00 AM");
  eq("cabs table: afternoon, midnight and noon (12-hour, capital AM and PM, a plain space)",
    [timeText("2026-11-25T10:15:00.000Z"), timeText("2026-11-24T18:30:00.000Z"), timeText("2026-11-25T06:30:00.000Z")], ["3:45 PM", "12:00 AM", "12:00 PM"]);
  eq("cabs table: the day is India's, not UTC's (19:00 UTC is already the next morning in Pune)", dayTime("2026-11-24T19:00:00.000Z", NOW), "25 Nov, 12:30 AM");
  eq("cabs table: a ride from another year says the year; one from this year does not", [dayText("2025-11-25T04:30:00.000Z", NOW), dayText(TEN_AM, NOW)], ["25 Nov 2025", "25 Nov"]);
  eq("cabs table: a ride that leaves as soon as it is approved shows ASAP and when it was asked, not a time to leave",
    whenCell({ tripType: "now", scheduledFor: TEN_AM, endsAt: null, createdAt: "2026-11-25T03:35:00.000Z" }, NOW), { main: "ASAP", sub: "asked 25 Nov, 9:05 AM" });
  eq("cabs table: a scheduled ride shows its time and nothing under it", whenCell({ tripType: "scheduled", scheduledFor: TEN_AM, endsAt: null, createdAt: TEN_AM }, NOW), { main: "25 Nov, 10:00 AM", sub: null });

  // Return: only a multi-day trip has a last day
  eq("cabs table: Return is a multi-day trip's last day (it runs to the end of it); one way and a single-day ride have none",
    [returnText({ tripType: "multiday", endsAt: "2026-11-28T18:29:59.999Z" }, NOW), returnText({ tripType: "scheduled", endsAt: null }, NOW), returnText({ tripType: "now", endsAt: null }, NOW), returnText({ tripType: "multiday", endsAt: null }, NOW)],
    ["28 Nov", null, null, null]);

  // Location
  eq("cabs table: a place is its first part (an office name, a landmark)",
    [shortPlace("MCCIA SB Road Office, 403 - A, Senapati Bapat Rd, Pune, Maharashtra 411016"), shortPlace("Pune Airport, Lohegaon, Pune"), shortPlace("Hinjewadi")], ["MCCIA SB Road Office", "Pune Airport", "Hinjewadi"]);
  eq("cabs table: a first part too short to mean anything (a plot number) brings the next one; a long name is cut with …",
    [shortPlace("403-A, Senapati Bapat Rd, Pune"), shortPlace("12, MG Road"), shortPlace("The Extraordinarily Long Name Of A Conference Venue, Pune")], ["403-A, Senapati Bapat Rd", "12, MG Road", "The Extraordinarily Long…"]);
  eq("cabs table: nothing to shorten gives nothing, and spaces are trimmed", [shortPlace(""), shortPlace("   "), shortPlace("  Airport  ")], ["", "", "Airport"]);
  eq("cabs table: Location is \"pickup → drop\", short, with the whole route (every stop, in order, in full) for the tooltip",
    routeText({ pickup: "MCCIA SB Road Office, 403 - A, Senapati Bapat Rd", dropoff: "Pune Airport, Lohegaon", stops: [] }),
    { short: "MCCIA SB Road Office → Pune Airport", full: "MCCIA SB Road Office, 403 - A, Senapati Bapat Rd → Pune Airport, Lohegaon" });
  eq("cabs table: with stops between it says how many (\"… (3 stops)\", \"… (1 stop)\") and the tooltip lists them in order",
    [routeText({ pickup: "MCCIA SB Road Office", dropoff: "Pune Airport", stops: [{ text: "A" }, { text: "B" }, { text: "C" }] }), routeText({ pickup: "MCCIA SB Road Office", dropoff: "Pune Airport", stops: [{ text: "Hotel" }] })],
    [{ short: "MCCIA SB Road Office → … (3 stops)", full: "MCCIA SB Road Office → A → B → C → Pune Airport" }, { short: "MCCIA SB Road Office → … (1 stop)", full: "MCCIA SB Road Office → Hotel → Pune Airport" }]);

  // Pending Requests: how long a request has waited
  const waited = (min: number) => waitingText(new Date(NOW - min * 60_000).toISOString(), NOW);
  eq("cabs table: how long a request has waited reads \"25 min\", \"3 h 5 min\", \"3 days\"",
    [waited(0), waited(25), waited(59), waited(60), waited(185), waited(2879), waited(2880), waited(4320)], ["0 min", "25 min", "59 min", "1 h 0 min", "3 h 5 min", "47 h 59 min", "2 days", "3 days"]);
  eq("cabs table: a request booked in the future (a clock a little off) waited 0 min, not a negative time", waitingText(new Date(NOW + 5 * 60_000).toISOString(), NOW), "0 min");
}
