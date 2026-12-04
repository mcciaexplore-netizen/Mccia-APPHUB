import "server-only";
import { sql } from "drizzle-orm";
import { db, rowsOf } from "./db";
import { tickets } from "@/db/design-schema";
import { ticketsBase } from "@/db/design-tickets-base";
import { logError } from "@/lib/log-error";

/**
 * Whether the database has migration 0059's columns (closing and re-ticketing: status_detail, closed_at, closed_by, close_note,
 * parent_ticket_id, reticket_number), and the ticket table every query should use accordingly.
 *
 * Drizzle names every column of a table in select(), insert() and returning(), so on a database without 0059 any query on the full
 * table fails, and with it every DesignDesk page. Queries go through T(): the full table once the columns are there, else the same
 * table without them (rows then have those fields undefined, read as "open, never closed, not a re-ticket"). Closing and re-ticketing
 * are offered only when closingReady() is true.
 *
 * The answer is cached: "there" for good (columns are never dropped while running), "not there" for a minute, so running the
 * migration turns the features on without a redeploy.
 */

const COLUMNS = ["status_detail", "closed_at", "closed_by", "close_note", "parent_ticket_id", "reticket_number"];
const RECHECK_MS = 60_000;
let known: { ready: boolean; at: number } | null = null;
let inFlight: Promise<boolean> | null = null;

async function check(): Promise<boolean> {
  try {
    const res = await db.execute(sql`
      SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_name = 'design_tickets' AND table_schema = current_schema() AND column_name IN (${sql.join(COLUMNS.map((c) => sql`${c}`), sql`, `)})`);
    return (rowsOf<{ n: number | string }>(res)[0]?.n ?? 0) == COLUMNS.length;
  } catch (e) {
    logError("[design] could not check for migration 0059's columns; closing stays off", e);
    return false;
  }
}

export async function closingReady(): Promise<boolean> {
  if (known && (known.ready || Date.now() - known.at < RECHECK_MS)) return known.ready;
  inFlight ??= check().then((ready) => {
    known = { ready, at: Date.now() };
    inFlight = null;
    return ready;
  });
  return inFlight;
}

/** The ticket table to query: typed as the full table either way (fields of 0059 may then be undefined). */
export async function T(): Promise<typeof tickets> {
  return (await closingReady()) ? tickets : (ticketsBase as unknown as typeof tickets);
}
