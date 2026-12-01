"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useToast } from "@/components/Toast";
import { cabsApi } from "./api";
import type { DriverOption, VehicleOption } from "./ride-options";
import { CancelRideDialog } from "./CancelRideDialog";
import type { RideBusy } from "@/lib/cabs/busy";
import type { RideView } from "./RideCard";
import { RideRowGroup, type QueueRide } from "./RideRowGroup";

export type { OtpState, QueueRide } from "./RideRowGroup";

/**
 * The admins' ride tables, compact: one line a ride. Pressing the name opens that ride's full details in a row below it (one at a time), and the name
 * column stays put while a narrow screen scrolls the table sideways. Three tables:
 *   "upcoming"  Upcoming Rides (assigned rides): Name | Date & Time | Location | Return | Driver | Status | Actions. The driver is plain text and the one
 *               button is a red Cancel, on a ride that has not expired (an expired ride has no buttons).
 *   "pending"   Pending Requests (rides waiting for a driver): Name | Date & Time | Location | Return | Driver | Vehicle | Actions. A Driver drop-down and a
 *               Vehicle drop-down, both there from the start, and a green Assign and a red Cancel.
 *   "trips"     All Trips (every ride): Name | Date & Time | Location | Return | Driver | Status | Actions (the green tick and the red X).
 * Each ride's line is in RideRowGroup; Cancel and the X ask for the reason here, in one dialog for the table. Only the driver starts a ride (by
 * entering the rider's OTP) and completes it, in the driver app. All Trips' filters are a plain form (the page reads them).
 */
export function AdminRidesView({ rides, drivers, vehicles, empty, variant = "trips", now, busy = {} }: {
  rides: QueueRide[]; drivers: DriverOption[]; vehicles: VehicleOption[]; empty: string; variant?: "upcoming" | "pending" | "trips"; now: number;
  /** For each ride that can still be changed: the drivers and vehicles with another ride that overlaps it (lib/cabs/bookings.ts, rideBusy). */
  busy?: Record<string, RideBusy>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<RideView | null>(null);
  const trips = variant === "trips";
  const cols = 7; // every table has seven columns
  const statusColumn = trips || variant === "upcoming";
  const vehicleColumn = variant === "pending";
  return (
    <>
      <div className="ride-table-wrap"><table className="ride-table" data-ride-table={variant}>
        <thead><tr>
          <th className="ride-sticky">Name</th><th>Date &amp; Time</th><th>Location</th><th>Return</th><th>Driver</th>{vehicleColumn && <th>Vehicle</th>}{statusColumn && <th>Status</th>}<th className="ride-actions text-right">Actions</th>
        </tr></thead>
        {rides.map((r) => (
          <RideRowGroup key={r.id} ride={r} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} onReject={setCancelling}
            variant={variant} cols={cols} now={now} drivers={drivers} vehicles={vehicles} busy={busy[r.id]} />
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
