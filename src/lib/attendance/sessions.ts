import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { db, rowsOf } from "./db";
import { attSessions, type AttSessionRow, type AttendanceRow } from "@/db/attendance-schema";
import { logError } from "./host-adapter";

/**
 * Several check-ins and check-outs a day (migration 0060, table att_sessions). Each check-in → check-out is a session; the day's
 * att_attendance row stays the summary (first check-in, last check-out, the sum of the sessions' hours).
 *
 * The code must work before scripts/apply-0060-attendance-sessions.sql has been run: sessionsReady() says whether the table is there
 * (cached: "there" for good, "not there" re-asked every minute, so running the script turns the feature on without a redeploy). Until
 * then MCCIA People keeps one check-in and one check-out a day, exactly as before.
 */

const RECHECK_MS = 60_000;
let known: { ready: boolean; at: number } | null = null;
let inFlight: Promise<boolean> | null = null;

export async function sessionsReady(): Promise<boolean> {
  if (known && (known.ready || Date.now() - known.at < RECHECK_MS)) return known.ready;
  inFlight ??= (async () => {
    try {
      const res = await db.execute(sql`select count(*)::int as n from information_schema.tables where table_name = 'att_sessions' and table_schema = current_schema()`);
      return Number(rowsOf<{ n: number | string }>(res)[0]?.n ?? 0) > 0;
    } catch (e) {
      logError("[attendance] could not check for att_sessions; one check-in a day", e);
      return false;
    }
  })().then((ready) => {
    known = { ready, at: Date.now() };
    inFlight = null;
    return ready;
  });
  return inFlight;
}

/** A day's sessions, oldest first. */
export async function sessionsOf(attendanceId: string): Promise<AttSessionRow[]> {
  return db.select().from(attSessions).where(eq(attSessions.attendanceId, attendanceId)).orderBy(asc(attSessions.checkInTime));
}

/**
 * A day's sessions, making the first one from the day's own row if it has none (a day checked in before the table existed, or before this
 * code): its check-in, and its check-out if the day was checked out. Two calls at once cannot make it twice for an open day (one open
 * session per day); for a closed day the second insert is a harmless duplicate guarded by re-reading.
 */
export async function ensureSessions(day: AttendanceRow): Promise<AttSessionRow[]> {
  const rows = await sessionsOf(day.id);
  if (rows.length || !day.checkInTime) return rows;
  try {
    await db.insert(attSessions).values({
      attendanceId: day.id,
      userId: day.userId,
      date: day.date,
      checkInTime: day.checkInTime,
      checkOutTime: day.checkOutTime,
      inMethod: day.checkInMethod,
      inPlace: day.checkInPlace,
      inLat: day.checkInLat,
      inLng: day.checkInLng,
      inIp: day.checkInIp,
      inAccuracyM: day.checkInAccuracyM,
      inDistanceM: day.checkInDistanceM,
      inArea: day.checkInArea,
      outMethod: day.checkOutMethod,
      outPlace: day.checkOutPlace,
      outLat: day.checkOutLat,
      outLng: day.checkOutLng,
      outIp: day.checkOutIp,
      outAccuracyM: day.checkOutAccuracyM,
      outDistanceM: day.checkOutDistanceM,
      outArea: day.checkOutArea,
    });
  } catch {
    // Made at the same moment by another request (one open session per day): use what is there.
  }
  return sessionsOf(day.id);
}

/** The time worked in finished sessions (ms), and when the open session (if any) began. */
export function sessionTotals(rows: Pick<AttSessionRow, "checkInTime" | "checkOutTime">[]): { closedMs: number; openSince: Date | null } {
  let closedMs = 0;
  let openSince: Date | null = null;
  for (const r of rows) {
    if (r.checkOutTime) closedMs += Math.max(0, +r.checkOutTime - +r.checkInTime);
    else openSince = r.checkInTime;
  }
  return { closedMs, openSince };
}
