"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarClock, MapPin, UserCheck, Users, X } from "lucide-react";
import { useToast } from "@/components/Toast";
import { cabsApi } from "./api";
import { AssignDialog, type DriverOption, type VehicleOption } from "./AssignDialog";
import { CancelRideDialog } from "./CancelRideDialog";
import { whenText, type RideView } from "./RideCard";

/** "waiting 25 min", "waiting 3 h". */
const waiting = (iso: string, now: number) => { const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} days`; };

/**
 * Pending Requests: rides waiting for a driver, longest-waiting first, as cards, each with Assign and Cancel. (Upcoming Rides, the assigned
 * ones, is a compact table: AdminRidesView.)
 */
export function RideQueueView({ rides, drivers = [], vehicles = [], now }: { rides: RideView[]; drivers?: DriverOption[]; vehicles?: VehicleOption[]; now: number }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [assigning, setAssigning] = useState<RideView | null>(null);
  const [cancelling, setCancelling] = useState<RideView | null>(null);
  const run = (fn: () => Promise<unknown>, done: string, after: () => void) => start(async () => {
    try { await fn(); toast.success(done); after(); router.refresh(); } catch (e) { toast.error((e as Error).message); }
  });
  if (!rides.length) {
    return <p className="glass p-6 text-center text-sm text-subtle" data-queue-empty>No ride is waiting for a driver.</p>;
  }
  return (
    <>
      <div className="grid gap-3 lg:grid-cols-2">
        {rides.map((r) => (
          <article key={r.id} className="glass space-y-3 p-4" data-ride={r.id}>
            <div className="min-w-0">
              <p className="font-bold text-ink">{r.requestedByName}{r.requestedByBranch && <span className="font-normal text-muted"> · {r.requestedByBranch}</span>}</p>
              <p className="text-xs font-semibold text-[#b45309]" data-waiting>Waiting {waiting(r.createdAt, now)}</p>
            </div>
            <p className="text-base"><b>{r.pickup}</b> → <b>{r.dropoff}</b></p>
            {r.stops.length > 0 && <p className="flex items-center gap-1.5 text-xs text-muted"><MapPin size={13} aria-hidden /> Via {r.stops.map((s) => s.text).join(", ")}</p>}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span className="flex items-center gap-1.5"><CalendarClock size={15} aria-hidden /> {whenText(r)}</span>
              <span className="flex items-center gap-1.5"><Users size={15} aria-hidden /> {r.passengers} {r.passengers === 1 ? "passenger" : "passengers"}</span>
            </div>
            {r.notes && <p className="text-xs text-muted">{r.notes}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn btn-primary btn-sm" disabled={pending} onClick={() => setAssigning(r)}><UserCheck size={14} /> Assign</button>
              <button className="btn btn-ghost btn-sm text-brand-red" disabled={pending} onClick={() => setCancelling(r)}><X size={14} /> Cancel</button>
            </div>
          </article>
        ))}
      </div>
      {assigning && <AssignDialog ride={assigning} drivers={drivers} vehicles={vehicles} pending={pending}
        onAssign={(v) => run(() => cabsApi(`/api/cabs/rides/${assigning.id}/assign`, "POST", v), "Ride assigned", () => setAssigning(null))} onClose={() => setAssigning(null)} />}
      {cancelling && <CancelRideDialog ride={cancelling} pending={pending} onClose={() => setCancelling(null)}
        onCancel={(reason) => run(() => cabsApi(`/api/cabs/rides/${cancelling.id}/cancel?as=admin`, "POST", { reason }), "Ride cancelled", () => setCancelling(null))} />}
    </>
  );
}
