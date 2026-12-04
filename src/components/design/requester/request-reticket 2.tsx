"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";

/**
 * The requester's Request Changes → Re-ticket on their closed request: makes the re-ticket (DF-0008R) and takes them to the request form
 * to add the new requirements. If Design Admin re-ticketed it meanwhile, they are told "DF-0008R already exists".
 */
export function RequestReticket({ ticketId, number, next }: { ticketId: string; number: string; next: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const confirm = () =>
    start(async () => {
      try {
        const res = await fetch(`/api/design/tickets/${ticketId}/reticket`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; id?: string; error?: string; message?: string };
        if (!res.ok || !data.ok || !data.id) {
          toast.error(data.error ?? "Something went wrong. Please try again.");
          setOpen(false);
          return router.refresh();
        }
        if (data.message) toast.success(data.message);
        router.push(`/design/request?reticket=${data.id}`);
      } catch {
        toast.error("Could not reach the server. Check your connection and try again.");
      }
    });

  return (
    <>
      <button type="button" className="btn btn-sm ds-btn-navy mt-3" onClick={() => setOpen(true)}>
        <RotateCcw size={15} aria-hidden /> Request Changes → Re-ticket
      </button>
      {open && (
        <Modal title={`Re-ticket ${number}?`} onClose={() => setOpen(false)}>
          <p className="text-sm text-ink">
            Create <strong>{next}</strong> to request changes on this design?
          </p>
          <p className="mt-2 text-sm ds-muted">The design team is told, and you add what you need changed on the request form next.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-sm ds-btn-navy" disabled={pending} onClick={confirm}>
              Yes, Re-ticket
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
