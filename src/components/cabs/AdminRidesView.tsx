"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronRight, KeyRound, Repeat, UserCheck, X } from "lucide-react";
import { useToast } from "@/components/Toast";
import { formatIST } from "@/lib/format";
import { returnText, routeText, whenCell } from "@/lib/cabs/ride-format";
import { cabsApi } from "./api";
import { AssignDialog, type DriverOption, type VehicleOption } from "./AssignDialog";
import { CancelRideDialog } from "./CancelRideDialog";
import { StatusBadge, whenText, type RideView } from "./RideCard";

/** Where an assigned ride's OTP stands (never the code: only the rider sees that). Upcoming Rides knows it; All Trips does not. */
export type OtpState = "active" | "locked" | "expired" | "none";
/** `expired`: pending or assigned and the pickup time has passed (decided on the server, lib/cabs/ride-order.ts); shown grey, with a badge. */
export type QueueRide = RideView & { otpState?: OtpState; otpExpiresAt?: string | null; expired?: boolean };

const OTP_BADGE: Record<OtpState, [string, string]> = {
  active: ["OTP active", "bg-green-tint text-brand-green-text"],
  locked: ["OTP locked (3 wrong tries)", "bg-red-tint text-brand-red"],
  expired: ["OTP expired", "bg-[#fef3c7] text-[#b45309]"],
  none: ["No OTP (starts without one)", "bg-alt text-muted"],
};

function Item({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <div className={wide ? "ride-wide" : undefined}><dt>{label}</dt><dd>{children}</dd></div>;
}

/**
 * The admins' ride tables, compact: one line a ride. Upcoming Rides ("upcoming": assigned rides, soonest first) and All Trips ("trips": every
 * ride, with its Status). Name | Date & Time | Location | Return | Driver | (Status) | Actions. Pressing the name opens that ride's full details
 * in a row below it (one at a time), and the name column stays put while a narrow screen scrolls the table sideways.
 *
 * Actions: Assign a ride with no driver yet (pending), Reassign one that has a driver (assigned), New OTP (after three wrong tries or once it
 * expired; the rider sees it, never this screen), and Reject (the red X: cancels a pending or assigned ride, with a reason the rider is told).
 * Only the driver starts a ride (by entering the rider's OTP) and completes it, in the driver app. All Trips' filters are a plain form (the page
 * reads them).
 */
export function AdminRidesView({ rides, drivers, vehicles, empty, variant = "trips", now }: {
  rides: QueueRide[]; drivers: DriverOption[]; vehicles: VehicleOption[]; empty: string; variant?: "upcoming" | "trips"; now: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<RideView | null>(null);
  const [reassigning, setReassigning] = useState<RideView | null>(null);
  const [cancelling, setCancelling] = useState<RideView | null>(null);
  const run = (fn: () => Promise<unknown>, done: string, after: () => void) => start(async () => {
    try { await fn(); toast.success(done); after(); router.refresh(); } catch (e) { toast.error((e as Error).message); }
  });
  const trips = variant === "trips";
  const cols = trips ? 7 : 6;
  return (
    <>
      <div className="ride-table-wrap"><table className="ride-table" data-ride-table={variant}>
        <thead><tr>
          <th className="ride-sticky">Name</th><th>Date &amp; Time</th><th>Location</th><th>Return</th><th>Driver</th>{trips && <th>Status</th>}<th className="ride-actions text-right">Actions</th>
        </tr></thead>
        {rides.map((r) => {
          const open = openId === r.id;
          const when = whenCell(r, now);
          const route = routeText(r);
          const back = returnText(r, now);
          const otp = r.otpState ? OTP_BADGE[r.otpState] : null;
          const reopenOtp = trips ? r.status === "assigned" && r.hasOtp : r.otpState === "locked" || r.otpState === "expired";
          return (
            <tbody key={r.id} className="ride-group" data-open={open ? "true" : undefined}>
              <tr className={r.expired ? "ride-row ride-expired" : "ride-row"} data-ride={r.id} data-expired={r.expired ? "true" : undefined}>
                <td className="ride-sticky">
                  <button type="button" className="ride-name" aria-expanded={open} aria-controls={`ride-detail-${r.id}`} title="Show the ride's details" onClick={() => setOpenId(open ? null : r.id)}>
                    <ChevronRight size={14} className="ride-chevron shrink-0" aria-hidden /><span className="truncate">{r.requestedByName}</span>
                  </button>
                </td>
                <td className="whitespace-nowrap"><span className="ride-when">{when.main}</span>{when.sub && <span className="block text-xs text-subtle">{when.sub}</span>}{r.expired && <span className="ride-expired-badge" data-expired-badge>Expired</span>}</td>
                <td className="ride-where" title={route.full}>{route.short}</td>
                <td className="whitespace-nowrap">{back ?? <span className="text-subtle">—</span>}</td>
                <td className="whitespace-nowrap">{r.driverName ?? <span className="text-subtle">Not assigned</span>}</td>
                {trips && <td><span className="ride-status"><StatusBadge status={r.status} /></span></td>}
                <td className="ride-actions"><div className="flex justify-end gap-1.5">
                  {r.status === "pending" && <button className="btn btn-primary btn-sm" disabled={pending} onClick={() => setAssigning(r)}><UserCheck size={14} /> Assign</button>}
                  {r.status === "assigned" && <button className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setReassigning(r)} data-reassign><Repeat size={14} /> Reassign</button>}
                  {r.status === "assigned" && reopenOtp && <button className="btn btn-ghost btn-sm" disabled={pending} title="Make a new OTP: the rider sees it on My Rides" aria-label="New OTP"
                    onClick={() => run(() => cabsApi(`/api/cabs/rides/${r.id}/otp/reset`, "POST"), "New OTP made. The rider sees it on My Rides.", () => {})}><KeyRound size={14} /></button>}
                  {(r.status === "pending" || r.status === "assigned") && <button className="btn btn-ghost btn-sm text-brand-red" disabled={pending} title="Reject this ride: it is cancelled, with a reason the rider is told" aria-label="Reject ride"
                    onClick={() => setCancelling(r)}><X size={15} /></button>}
                </div></td>
              </tr>
              {open && (
                <tr className="ride-detail-row" data-ride-detail={r.id}>
                  <td colSpan={cols}>
                    <div className="ride-detail" id={`ride-detail-${r.id}`} role="region" aria-label={`Details of ${r.requestedByName}'s ride`}>
                      <dl className="ride-dl">
                        <Item label="Pickup">{r.pickup}</Item>
                        <Item label="Drop-off">{r.dropoff}</Item>
                        <Item label="Stops, in order">{r.stops.length ? <ol className="list-decimal pl-4">{r.stops.map((s, i) => <li key={i}>{s.text}</li>)}</ol> : <span className="text-subtle">None</span>}</Item>
                        <Item label="Passengers">{r.passengers}</Item>
                        <Item label="When">{whenText(r)}</Item>
                        <Item label="Return">{back ? `${back} (the last day of the trip)` : <span className="text-subtle">One way</span>}</Item>
                        <Item label="Driver">{r.driverName ?? <span className="text-subtle">Not assigned yet</span>}</Item>
                        <Item label="Vehicle">{r.vehiclePlate ? `${r.vehiclePlate}${r.vehicleModel ? ` (${r.vehicleModel})` : ""}` : <span className="text-subtle">Not assigned yet</span>}</Item>
                        <Item label="Requested by">{r.requestedByName}{r.requestedByBranch ? ` · ${r.requestedByBranch}` : ""}</Item>
                        <Item label="Booked on">{formatIST(r.createdAt)}</Item>
                        <Item label="Status"><StatusBadge status={r.status} />{r.expired && <><span className="ride-expired-badge ml-2">Expired</span><span className="mt-1 block text-xs text-muted">Its pickup time has passed and it was never started.</span></>}</Item>
                        {(otp || (r.status === "assigned" && trips)) && (
                          <Item label="OTP (the rider shows it to the driver)">
                            {otp ? <span className={`inline-block rounded-pill px-2.5 py-0.5 text-xs font-semibold ${otp[1]}`} data-otp-state={r.otpState}>{otp[0]}</span>
                              : <span>{r.hasOtp ? "Made when the ride was assigned" : "None (the ride starts without one)"}</span>}
                            {r.otpState === "active" && r.otpExpiresAt && <span className="mt-1 block text-xs text-muted">The rider&apos;s OTP works until {formatIST(r.otpExpiresAt)}.</span>}
                            <span className="mt-1 block text-xs text-subtle">Only the rider sees the code, on My Rides.</span>
                          </Item>
                        )}
                        <Item label="Notes" wide>{r.notes ? <span className="whitespace-pre-wrap">{r.notes}</span> : <span className="text-subtle">None</span>}</Item>
                        {r.status === "cancelled" && r.cancelReason && <Item label="Cancelled" wide>{r.cancelledByName ? `by ${r.cancelledByName}: ` : ""}{r.cancelReason}</Item>}
                      </dl>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
        {rides.length === 0 && <tbody><tr><td colSpan={cols} className="text-subtle" data-queue-empty>{empty}</td></tr></tbody>}
      </table></div>
      {assigning && <AssignDialog ride={assigning} drivers={drivers} vehicles={vehicles} pending={pending}
        onAssign={(v) => run(() => cabsApi(`/api/cabs/rides/${assigning.id}/assign`, "POST", v), "Ride assigned", () => setAssigning(null))} onClose={() => setAssigning(null)} />}
      {reassigning && <AssignDialog reassign ride={reassigning} drivers={drivers} vehicles={vehicles} pending={pending}
        onAssign={(v) => run(() => cabsApi(`/api/cabs/rides/${reassigning.id}/reassign`, "POST", v), "Ride reassigned. The rider and the drivers were told.", () => setReassigning(null))} onClose={() => setReassigning(null)} />}
      {cancelling && <CancelRideDialog ride={cancelling} pending={pending} onClose={() => setCancelling(null)}
        onCancel={(reason) => run(() => cabsApi(`/api/cabs/rides/${cancelling.id}/cancel?as=admin`, "POST", { reason }), "Ride cancelled", () => setCancelling(null))} />}
    </>
  );
}
