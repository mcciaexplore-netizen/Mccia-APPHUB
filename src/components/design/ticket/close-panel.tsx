"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCheck, RotateCcw, XCircle } from "lucide-react";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import type { TicketDetail } from "@/lib/design/detail";
import { NOT_CLOSABLE, isClosedState } from "@/lib/design/closing-rules";
import { ClosedBanner } from "../closed-banner";

type Kind = "with_review" | "without_review";

/** Calls one of the ticket routes (/api/design/tickets/[id]/close | reticket | review). */
async function post(id: string, what: "close" | "reticket" | "review", body: Record<string, unknown> = {}) {
  try {
    const res = await fetch(`/api/design/tickets/${id}/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string; id?: string; number?: string };
    return res.ok && data.ok ? { ...data, ok: true as const } : { ok: false as const, error: data.error ?? "Something went wrong. Please try again." };
  } catch {
    return { ok: false as const, error: "Could not reach the server. Check your connection and try again." };
  }
}

/**
 * Design Admin's closing on the ticket page. Open / in progress: Mark as reviewed, Close with review, Close without review; reviewed: the
 * two closes; closed: the closed banner and Re-ticket (DF-0008 → DF-0008R). The buttons are for leads only; the banner is for everyone.
 */
export function ClosePanel({ d, lead }: { d: TicketDetail; lead: boolean }) {
  const t = d.card;
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [closing, setClosing] = useState<Kind | null>(null);
  const [note, setNote] = useState("");

  const closed = isClosedState(t.closeState);
  // Before migration 0059 is run: no close / re-ticket controls (the page is as it was).
  if (!d.closingEnabled) return null;

  const run = (what: "close" | "reticket" | "review", body: Record<string, unknown>, then: (r: { id?: string }) => void) =>
    start(async () => {
      const r = await post(t.id, what, body);
      if (!r.ok) return void toast.error(r.error);
      if (r.message) toast.success(r.message);
      then(r);
    });

  return (
    <>
      {t.awaitingRequirements && !closed && (
        <p className="mt-3 rounded-lg bg-[var(--ds-amber-tint)] px-3 py-2 text-sm text-[#92400e]">Waiting for the requester to add their new requirements (they have been sent a link to the request form).</p>
      )}

      {closed && d.closed ? (
        // Request changes → Re-ticket is in the tab row below (ReticketButton).
        <ClosedBanner info={d.closed} reticket={t.reticketedAs} reticketHref={(id) => `/design/admin/tickets/${id}`} />
      ) : (
        lead &&
        !NOT_CLOSABLE.includes(t.status) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {t.closeState !== "reviewed" ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => run("review", {}, () => router.refresh())}>
                <CheckCheck size={15} aria-hidden /> Mark as Reviewed
              </button>
            ) : (
              <span className="ds-badge ds-tone-green self-center">Reviewed</span>
            )}
            <button type="button" className="btn btn-sm ds-btn-navy" disabled={pending} onClick={() => setClosing("with_review")}>
              <CheckCheck size={15} aria-hidden /> Close with Review
            </button>
            <button type="button" className="btn btn-sm ds-btn-outline-red" disabled={pending} onClick={() => setClosing("without_review")}>
              <XCircle size={15} aria-hidden /> Close without Review
            </button>
          </div>
        )
      )}

      {closing && (
        <Modal title={`Close Ticket ${t.number}?`} onClose={() => setClosing(null)}>
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="ds-label mb-1">Status</legend>
            {(["with_review", "without_review"] as const).map((k) => (
              <label key={k} className="flex items-center gap-2">
                <input type="radio" name="close-kind" checked={closing === k} onChange={() => setClosing(k)} />
                {k === "with_review" ? "Closed with review" : "Closed without review"}
              </label>
            ))}
          </fieldset>
          <label className="ds-label mt-4 flex flex-col gap-1">
            Note (optional)
            <textarea className="input min-h-24" value={note} maxLength={1000} placeholder="Design delivered and approved…" onChange={(e) => setNote(e.target.value)} />
          </label>
          <p className="mt-2 text-xs ds-muted">The requester is told by email and in the hub bell. The ticket is locked once closed.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setClosing(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-sm ds-btn-navy"
              disabled={pending}
              onClick={() =>
                run("close", { kind: closing, note }, () => {
                  setClosing(null);
                  setNote("");
                  router.refresh();
                })
              }
            >
              Close Ticket
            </button>
          </div>
        </Modal>
      )}

    </>
  );
}

/**
 * Request changes → Re-ticket, for a design lead on a closed ticket (in the ticket page's tab row): makes DF-0008R (or R2 ...) linked to
 * this one, asks the requester to add the new requirements, and opens it. Shown only while there is no open re-ticket already.
 */
export function ReticketButton({ d, lead }: { d: TicketDetail; lead: boolean }) {
  const t = d.card;
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [reticketing, setReticketing] = useState(false);
  if (!lead || !d.closingEnabled || !isClosedState(t.closeState) || t.reticketedAs?.open || !d.nextReticket) return null;
  const nextNumber = d.nextReticket;
  const run = (what: "reticket", body: Record<string, unknown>, then: (r: { id?: string }) => void) =>
    start(async () => {
      const r = await post(t.id, what, body);
      if (!r.ok) return void toast.error(r.error);
      if (r.message) toast.success(r.message);
      then(r);
    });
  return (
    <>
      <button type="button" className="btn btn-sm ds-btn-navy" disabled={pending} onClick={() => setReticketing(true)}>
        <RotateCcw size={15} aria-hidden /> Request changes → Re-ticket {nextNumber}
      </button>
      {reticketing && (
        <Modal title={`Re-ticket ${t.number}?`} onClose={() => setReticketing(false)}>
          <p className="text-sm text-ink">
            This will create a new ticket <strong>{nextNumber}</strong> linked to <strong>{t.number}</strong>.
          </p>
          <p className="mt-2 text-sm ds-muted">The original requester will be notified to add their new requirements.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReticketing(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-sm ds-btn-navy"
              disabled={pending}
              onClick={() =>
                run("reticket", {}, (r) => {
                  setReticketing(false);
                  if (r.id) router.push(`/design/admin/tickets/${r.id}`);
                  else router.refresh();
                })
              }
            >
              Create {nextNumber}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
