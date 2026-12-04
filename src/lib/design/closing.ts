import "server-only";
import { and, eq, ilike, isNull, notInArray, or } from "drizzle-orm";
import { db } from "./db";
import { attachments, tickets, type Ticket } from "@/db/design-schema";
import { audit } from "./audit";
import { DesignError, type SessionUser } from "./dal";
import { claimFiles, releaseFiles } from "./files";
import { RETIRED_TYPE_KEYS, checkRequest, languagesOf, ticketTitle, type RequestInput } from "./form";
import { formTypes, getHolidays, minDelivery } from "./config";
import { peopleByIds } from "./host-adapter";
import * as notice from "./notify";
import { deliveryDueAt, FORM_GRACE_HOURS, priorityFor } from "./sla";
import { istDate } from "./rules";
import { getTicket, reticketsOf, statusSideEffects } from "./tickets";
import { NOT_CLOSABLE, RETICKET_PREFIX, awaitingRequirements, closeState, getReticketId, isClosedState, reticketBase } from "./closing-rules";
import { T, closingReady } from "./ticket-table";

/**
 * Design Admin: a lead marks a ticket reviewed, closes it (with or without review) and re-tickets a closed one (DF-0008 → DF-0008R), and
 * the requester fills in the re-ticket's new requirements on the request form. Leads only, except filling a re-ticket (its requester).
 * The production driver has no transactions: each step stands on its own, ordered so a half-done step is harmless.
 */

const leadOnly = (u: SessionUser) => {
  if (!u.lead) throw new DesignError("Only Design Admin (a design lead) can do this.");
};

/** Closing and re-ticketing need migration 0059's columns (ticket-table.ts); until it is run they are switched off. */
async function needColumns() {
  if (!(await closingReady())) throw new DesignError("Closing and re-ticketing are not available yet: the database update (migration 0059) has not been run.");
}

async function closable(id: string): Promise<Ticket> {
  const t = await getTicket(id);
  if (!t) throw new DesignError("That ticket was not found.");
  if (isClosedState(closeState(t.status, t.statusDetail))) throw new DesignError(`${t.number} is already closed.`);
  if (NOT_CLOSABLE.includes(t.status))
    throw new DesignError(t.status === "pending_review" ? "Accept or decline this request first." : t.status === "declined" ? "This request was declined." : "This is an older version: work on the newest one.");
  return t;
}

export async function markReviewed(u: SessionUser, id: string): Promise<void> {
  leadOnly(u);
  await needColumns();
  const t = await closable(id);
  if (t.statusDetail === "reviewed") return;
  await db.update(await T()).set({ statusDetail: "reviewed", updatedAt: new Date() }).where(eq(tickets.id, id));
  await audit(id, u.id, "Marked as reviewed");
}

export type CloseKind = "with_review" | "without_review";

/** Closes the ticket: locked, review links withdrawn (as any close), who, when and the note kept; the requester is told. */
export async function closeTicket(u: SessionUser, id: string, kind: CloseKind, note: string): Promise<Ticket> {
  leadOnly(u);
  await needColumns();
  if (kind !== "with_review" && kind !== "without_review") throw new DesignError("Choose how the ticket is closed.");
  const t = await closable(id);
  const why = (note ?? "").trim().slice(0, 1000);
  const to = kind === "with_review" ? "closed" : "closed_without_approval";
  const now = new Date();
  const [done] = await db
    .update(await T())
    .set({
      ...(await statusSideEffects(t, to)),
      status: to,
      statusDetail: kind === "with_review" ? "closed" : "closed_without_review",
      closedAt: now,
      closedBy: u.id,
      closeNote: why,
      updatedAt: now,
    })
    // Not closed meanwhile by someone else.
    .where(and(eq(tickets.id, id), notInArray(tickets.status, ["closed", "closed_without_approval"])))
    .returning();
  if (!done) throw new DesignError(`${t.number} is already closed.`);
  await audit(id, u.id, kind === "with_review" ? "Closed with review" : "Closed without review", why ? { note: why } : {});
  await notice.closedByTeam(done, kind === "with_review", why);
  return done;
}

/** The next re-ticket in this ticket's family (DF-0008, DF-0008R, DF-0008R2 ...), whichever of them is re-ticketed. */
export async function nextReticket(parent: Pick<Ticket, "number" | "reticketNumber">): Promise<{ n: number; number: string }> {
  const base = reticketBase(parent.number);
  if (!(await closingReady())) return { n: 1, number: getReticketId(parent.number, 1) };
  const family = await db
    .select({ n: tickets.reticketNumber })
    .from(await T())
    .where(or(eq(tickets.number, base), ilike(tickets.number, `${base}R%`)));
  const n = Math.max(parent.reticketNumber ?? 0, ...family.map((f) => f.n ?? 0)) + 1;
  return { n, number: getReticketId(parent.number, n) };
}

/**
 * Re-tickets a closed ticket, by a design lead or by its requester (Request Changes): a new ticket (DF-0008R, then DF-0008R2 ...) for the
 * same requester and department, accepted (New), with nothing else filled in; the requester adds their new requirements on the request
 * form. The closed ticket stays closed; its history says what it was re-ticketed as. Whoever comes second gets "DF-0008R already exists".
 */
export async function reticket(u: SessionUser, id: string): Promise<Ticket> {
  await needColumns();
  const parent = await getTicket(id);
  // A design lead, or the person who asked for the design (their own tickets only; anyone else gets "not found").
  const byRequester = !u.lead;
  if (!parent || (byRequester && parent.requesterId !== u.id)) throw new DesignError("That ticket was not found.");
  if (!isClosedState(closeState(parent.status, parent.statusDetail))) throw new DesignError("Only a closed ticket can be re-ticketed. Close it first.");
  // Re-ticketed already (the lead and the requester at the same time, or twice): the second one is told, nothing new is made.
  const latest = (await reticketsOf([id])).get(id);
  if (latest?.open) throw new DesignError(`${latest.number} already exists.`);
  const { n, number } = await nextReticket(parent);
  const title = `${RETICKET_PREFIX}${parent.title.replace(RETICKET_PREFIX, "")}`.slice(0, 200);
  let made: Ticket | undefined;
  try {
    [made] = await db
      .insert(await T())
      .values({
        number,
        title,
        brief: "",
        // Required by the table; replaced by what the requester chooses on the form.
        designTypeId: parent.designTypeId,
        requirements: [],
        details: {},
        department: parent.department,
        requesterId: parent.requesterId,
        status: "new",
        statusDetail: "open",
        parentTicketId: parent.id,
        reticketNumber: n,
        tags: ["reticket"],
        perItem: true,
      })
      .returning();
  } catch (e) {
    const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505" || /duplicate key|unique/i.test(String(e))) throw new DesignError(`${number} already exists.`);
    throw e;
  }
  await audit(made.id, u.id, "Created", { via: byRequester ? "re-ticket by the requester (changes requested)" : "re-ticket", from: parent.number });
  await audit(parent.id, u.id, `Re-ticketed as ${made.number}`, { reticket: made.number, by: byRequester ? "requester" : "design lead" });
  // The requester asked for changes: Design Admin is told (they add the requirements themselves next). A lead re-ticketed: the requester
  // is asked to add their new requirements.
  if (byRequester) await notice.reticketedByRequester(parent, made, u.name);
  else await notice.reticketed(parent, made);
  return made;
}

/** A re-ticket waiting for its requester's new requirements, for the request form (null if it is not theirs or already filled in). */
export async function reticketToFill(u: SessionUser, id: string): Promise<{ id: string; number: string; parentNumber: string | null; department: string | null } | null> {
  if (!(await closingReady())) return null;
  const t = await getTicket(id);
  if (!t || t.requesterId !== u.id || !awaitingRequirements(t) || isClosedState(closeState(t.status, t.statusDetail))) return null;
  const parent = t.parentTicketId ? await getTicket(t.parentTicketId) : null;
  return { id: t.id, number: t.number, parentNumber: parent?.number ?? null, department: t.department };
}

/**
 * The requester's new requirements for a re-ticket, from the request form (checked exactly as a new request). The ticket keeps its
 * number and stays accepted; the leads are told.
 */
export async function fillReticket(u: SessionUser, id: string, input: RequestInput): Promise<{ id: string; number: string; trackingUrl: string }> {
  const t = await reticketToFill(u, id);
  if (!t) throw new DesignError("This re-ticket was not found, or its requirements were already added.");
  const types = new Map([...(await formTypes())].filter(([k]) => !RETIRED_TYPE_KEYS.includes(k)));
  const [earliest, hols] = await Promise.all([minDelivery(new Date(Date.now() - FORM_GRACE_HOURS * 3_600_000)), getHolidays()]);
  const checked = checkRequest(input, types, istDate(), earliest);
  if (!checked.ok) throw new DesignError(checked.error);
  const r = checked.value;
  const claimed = await claimFiles(u.id, r.fileIds, "attachment");
  try {
    const names = new Map([...types.values()].map((x) => [x.key, x.name]));
    const [done] = await db
      .update(await T())
      .set({
        title: `${RETICKET_PREFIX}${ticketTitle(r, names)}`.slice(0, 200),
        brief: r.brief,
        designTypeId: types.get(r.requirements[0])!.id,
        requirements: r.requirements,
        details: r.details,
        eventName: r.eventName,
        eventDate: r.eventDate,
        deliveryDate: r.deliveryDate,
        department: r.department ?? t.department ?? u.department,
        referenceLinks: r.referenceLinks,
        priority: priorityFor(r.deliveryDate, istDate(), hols),
        dueAt: deliveryDueAt(r.deliveryDate),
        updatedAt: new Date(),
      })
      // Still unfilled (not filled in twice from two tabs).
      .where(and(eq(tickets.id, id), eq(tickets.brief, ""), isNull(tickets.closedAt)))
      .returning();
    if (!done) throw new DesignError("This re-ticket's requirements were already added.");
    if (claimed.length) await db.insert(attachments).values(claimed.map((f) => ({ ticketId: done.id, fileId: f.id, uploadedBy: u.id })));
    const designs = r.requirements.map((k) => names.get(k) ?? k);
    await audit(done.id, u.id, "Requirements added", { via: "request form", designs });
    const who = (await peopleByIds([u.id])).get(u.id)?.name ?? u.name;
    await notice.reticketFilled(done, who, `Designs: ${designs.join(", ")}\nLanguage: ${languagesOf(r.details).join(", ")}\nNeeded by: ${r.deliveryDate}`);
    return { id: done.id, number: done.number, trackingUrl: notice.trackingUrl(done.number) };
  } catch (e) {
    await releaseFiles(claimed.map((f) => f.id));
    throw e;
  }
}
