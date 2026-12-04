/**
 * Closing and re-ticketing, as pure rules (the server, the ticket pages and the lists share them). See closing.ts for the actions.
 *
 * A ticket's close state is read from two columns: the workflow `status` (closed / closed_without_approval also come from the older
 * requester flow) and the lead's `status_detail` (reviewed, closed, closed_without_review). Re-tickets are numbered after the ticket they
 * reopen: DF-0008 → DF-0008R → DF-0008R2 → DF-0008R3.
 */

import type { StatusDetail, TicketStatus } from "@/db/design-schema";

/**
 * The number of the `num`-th re-ticket of a ticket. The base is the original number: a version suffix (-V2) and any earlier re-ticket
 * suffix (R, R2 ...) are dropped first, so re-ticketing DF-0008R gives DF-0008R2, not DF-0008RR.
 */
export const getReticketId = (parentNumber: string, num: number) => {
  const base = reticketBase(parentNumber);
  return num === 1 ? `${base}R` : `${base}R${num}`;
};
export const reticketBase = (number: string) => number.replace(/-V\d+$/, "").replace(/R\d*$/, "");

export type CloseState = "open" | "in_progress" | "reviewed" | "closed" | "closed_without_review";

/** Where a ticket stands for the lead's close controls. Not yet accepted, declined or superseded tickets are "open" but cannot be closed. */
export function closeState(status: TicketStatus, detail: StatusDetail | null | undefined): CloseState {
  if (status === "closed_without_approval" || detail === "closed_without_review") return "closed_without_review";
  if (status === "closed" || detail === "closed") return "closed";
  if (detail === "reviewed") return "reviewed";
  if (status === "new" || status === "pending_review") return "open";
  return "in_progress";
}

export const isClosedState = (s: CloseState) => s === "closed" || s === "closed_without_review";

/** Statuses a lead cannot close from: not yet accepted (accept or decline it), declined, or an older version (superseded). */
export const NOT_CLOSABLE: TicketStatus[] = ["pending_review", "declined", "superseded"];

export const CLOSE_LABEL: Record<"closed" | "closed_without_review", string> = {
  closed: "Closed with review",
  closed_without_review: "Closed without review",
};

/** The status column of the ticket list for a closed ticket. */
export const closedListLabel = (s: CloseState, reticketed: boolean) => (reticketed ? "Re-ticketed" : s === "closed_without_review" ? "Closed (no review)" : "Closed");

/** A re-ticket the requester has not filled in yet (made by a lead with only the requester, department and title). */
export const awaitingRequirements = (t: { parentTicketId: string | null; brief: string; requirements: string[] }) => !!t.parentTicketId && !t.brief && !t.requirements.length;

export const RETICKET_PREFIX = "[RETICKET] ";

/** What the closed banner shows. `at` and `by` are null for tickets closed before closing was recorded (or closed by the requester). */
export type ClosedInfo = { at: string | null; by: string | null; note: string; withReview: boolean };
