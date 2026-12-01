"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useToast } from "@/components/Toast";
import { cabsApi } from "./api";
import type { DriverOption, VehicleOption } from "./AssignDialog";
import { CancelRideDialog } from "./CancelRideDialog";
import type { RideBusy } from "@/lib/cabs/busy";
import type { RideView } from "./RideCard";
import { RideRowGroup, type QueueRide } from "./RideRowGroup";

export type { OtpState, QueueRide } from "./RideRowGroup";

/**
 * The admins' ride tables, compact: one line a ride. Upcoming Rides ("upcoming": assigned rides) and All Trips ("trips": every ride, with its Status).
 * Name | Date & Time | Location | Return | Driver | (Status) | Actions. Pressing the name opens that ride's full details in a row below it (one at
 * a time), and the name column stays put while a narrow screen scrolls the table sideways. Each ride's line, its Driver drop-down and its two buttons,
 * the green tick (confirm) and the red X (reject), are in RideRowGroup; the X asks for the reason here, in one dialog for the table. Only the driver
 * starts a ride (by entering the rider's OTP) and completes it, in the driver app. All Trips' filters are a plain form (the page reads them).
 */
export function AdminRidesView({ rides, drivers, vehicles, empty, variant = "trips", now, busy = {} }: {
  rides: QueueRide[]; drivers: DriverOption[]; vehicles: VehicleOption[]; empty: string; variant?: "upcoming" | "trips"; now: number;
  /** For each ride that can still be changed: the drivers and vehicles with another ride that overlaps it (lib/cabs/bookings.ts, rideBusy). */
  busy?: Record<string, RideBusy>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<RideView | null>(null);
  const trips = variant === "trips";
  const cols = trips ? 7 : 6;
  return (
    <>
      <div className="ride-table-wrap"><table className="ride-table" data-ride-table={variant}>
        <thead><tr>
          <th className="ride-sticky">Name</th><th>Date &amp; Time</th><th>Location</th><th>Return</th><th>Driver</th>{trips && <th>Status</th>}<th className="ride-actions text-right">Actions</th>
        </tr></thead>
        {rides.map((r) => (
          <RideRowGroup key={r.id} ride={r} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} onReject={setCancelling}
            trips={trips} cols={cols} now={now} drivers={drivers} vehicles={vehicles} busy={busy[r.id]} />
        ))}
        {rides.length === 0 && <tbody><tr><td colSpan={cols} className="text-muted" data-queue-empty>{empty}</td></tr></tbody>}
      </table></div>
      {cancelling && <CancelRideDialog ride={cancelling} pending={pending} onClose={() => setCancelling(null)}
        onCancel={(reason) => start(async () => {
          try { await cabsApi(`/api/cabs/rides/${cancelling.id}/cancel?as=admin`, "POST", { reason }); toast.success("Ride cancelled"); setCancelling(null); router.refresh(); } catch (e) { toast.error((e as Error).message); }
        })} />}
    </>
  );
}
