import Link from "next/link";
import { CheckCircle2, Link2 } from "lucide-react";
import { CLOSE_LABEL, type ClosedInfo } from "@/lib/design/closing-rules";
import { formatDateTime } from "./ui";

/**
 * A closed ticket's banner, for the team's ticket page and the requester's (read only): who closed it, when, the note and how it was
 * closed, and the re-ticket it was reopened as (`reticketHref` says where that link goes for this viewer).
 */
export function ClosedBanner({ info, reticket, reticketHref, children }: { info: ClosedInfo; reticket: { id: string; number: string } | null; reticketHref: (id: string) => string; children?: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-lg border border-[var(--ds-line)] bg-[var(--ds-grey-tint)] px-4 py-3 text-sm text-ink">
      <p className="flex items-center gap-2 font-bold">
        <CheckCircle2 size={16} className="text-[var(--ds-green)]" aria-hidden /> Ticket Closed
      </p>
      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
        <dt className="ds-muted">Closed by</dt>
        <dd>{info.by ?? "—"}</dd>
        <dt className="ds-muted">Date</dt>
        <dd suppressHydrationWarning>{info.at ? formatDateTime(info.at) : "—"}</dd>
        {info.note && (
          <>
            <dt className="ds-muted">Note</dt>
            <dd className="whitespace-pre-wrap break-words">{info.note}</dd>
          </>
        )}
        <dt className="ds-muted">Status</dt>
        <dd>{CLOSE_LABEL[info.withReview ? "closed" : "closed_without_review"]}</dd>
      </dl>
      {reticket && (
        <p className="mt-2">
          <Link href={reticketHref(reticket.id)} className="inline-flex items-center gap-1.5 font-semibold text-[var(--ds-navy)] hover:underline">
            <Link2 size={14} aria-hidden /> This ticket was re-opened as {reticket.number} →
          </Link>
        </p>
      )}
      {children}
    </div>
  );
}
