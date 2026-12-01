"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Check, ChevronRight, KeyRound, Loader2, ShieldAlert, X } from "lucide-react";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { formatIST } from "@/lib/format";
import { NO_BUSY, busyText, forceMessage, type BusySpan, type RideBusy } from "@/lib/cabs/busy";
import { returnText, routeText, waitingText, whenCell } from "@/lib/cabs/ride-format";
import { cabsApi } from "./api";
import type { DriverOption, VehicleOption } from "./ride-options";
import { StatusBadge, whenText, type RideView } from "./RideCard";

/** Where an assigned ride's OTP stands (never the code: only the rider sees that). Upcoming Rides knows it; All Trips does not. */
export type OtpState = "active" | "locked" | "expired" | "none";
/** `expired`: pending or assigned and the pickup time has passed (decided on the server, lib/cabs/ride-order.ts); shown grey, with a badge. */
export type QueueRide = RideView & { otpState?: OtpState; otpExpiresAt?: string | null; expired?: boolean };

const OTP_BADGE: Record<OtpState, [string, string]> = {
  active: ["OTP active", "bg-green-tint text-brand-green-text"],
  locked: ["OTP locked (3 wrong tries)", "bg-red-tint text-brand-red"],
  expired: ["OTP expired", "ride-otp-expired"],
  none: ["No OTP (starts without one)", "bg-alt text-muted"],
};

function Item({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <div className={wide ? "ride-wide" : undefined}><dt>{label}</dt><dd>{children}</dd></div>;
}

/**
 * One ride in the admins' table: its line, and (while its name is pressed open) its details underneath. Three tables use it:
 *   "upcoming"  Upcoming Rides: assigned rides. The driver is plain text (no drop-down), the Status says Assigned or Expired, and the one button is a red
 *               Cancel (cancels the ride, with a reason the rider is told; the driver and the vehicle are free again), and an expired ride (its pickup time
 *               has passed) has none: no action buttons at all.
 *   "pending"   Pending Requests: rides waiting for a driver. A Driver drop-down and a Vehicle drop-down side by side, both there from the start (the
 *               vehicles are not narrowed by the driver); the Actions are a green Assign (on once both are chosen) and a red Cancel.
 *   "trips"     All Trips: every ride, with its Status and the green tick / red X (below).
 *
 * The Driver column is a drop-down. On an assigned ride, choosing another driver reassigns it at once, keeping the car (the rider, the old driver and
 * the new one are told); a spinner shows while it saves, a tick when it has, and an error (with the old driver put back) when it has not. On a
 * pending ride a car is needed as well (drivers have no car of their own, and none is picked for you), so choosing a driver brings up a car box, and
 * the green tick confirms the pair. A ride that is expired, started or finished has its drop-down switched off. The car of an assigned ride is
 * changed in its details. Actions: the green tick (confirm a pending ride; on an assigned one it just shows it is confirmed) and the red X (reject:
 * the ride is cancelled, with a reason the rider is told).
 *
 * A driver or car with another ride that overlaps this one (2 hours either side; every day of a multi-day trip) is greyed out and says when:
 * "Busy 28 Nov–1 Dec". `busy` comes from the page (the server worked it out), so it is right the first time a drop-down is opened. In Pending Requests a
 * busy one simply can't be chosen. In All Trips only (`canForce`), for an emergency an admin can press "Force assign": the busy ones can then be chosen,
 * after a warning that names the other ride, and the server logs that it was forced.
 */
export function RideRowGroup({ ride: r, open, onToggle, onReject, variant, cols, now, drivers, vehicles, busy = NO_BUSY }: {
  ride: QueueRide; open: boolean; onToggle: () => void; onReject: (r: RideView) => void; variant: "upcoming" | "pending" | "trips"; cols: number; now: number;
  drivers: DriverOption[]; vehicles: VehicleOption[]; busy?: RideBusy;
}) {
  const trips = variant === "trips";
  const readOnly = variant === "upcoming";
  const queue = variant === "pending";
  const router = useRouter();
  const toast = useToast();
  const askConfirm = useConfirm();
  const [, refresh] = useTransition();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);
  const [force, setForce] = useState(false);
  const [pickDriver, setPickDriver] = useState("");
  const [pickVehicle, setPickVehicle] = useState("");
  // The driver just chosen on an assigned ride, shown until the refreshed list carries it (ignored once the ride's driver is no longer the one it was chosen over).
  const [chosen, setChosen] = useState<{ over: string | null; id: string } | null>(null);

  const when = whenCell(r, now);
  const route = routeText(r);
  const back = returnText(r, now);
  const otp = r.otpState ? OTP_BADGE[r.otpState] : null;
  const editable = !readOnly && !r.expired && (r.status === "pending" || r.status === "assigned");
  const isPending = r.status === "pending";
  const current = r.driverId ?? null;
  const offered = current && !drivers.some((d) => d.id === current) ? [{ id: current, name: r.driverName ?? "Current driver" }, ...drivers] : drivers;
  const driverBusy = (id: string) => id !== current && !!busy.drivers[id]?.length;
  const vehicleBusy = (id: string) => id !== r.vehicleId && !!busy.vehicles[id]?.length;
  const canForce = trips; // Force assign is an All Trips option; Pending Requests has none
  const anyBusy = canForce && editable && (offered.some((d) => driverBusy(d.id)) || vehicles.some((v) => vehicleBusy(v.id)));
  const shownDriver = isPending ? pickDriver : chosen && chosen.over === current ? chosen.id : (current ?? "");
  const canNewOtp = trips && !r.expired && r.status === "assigned" && r.hasOtp;

  /** One save: a spinner while it runs, then a tick for a moment; an error is a message, and `undo` puts the screen back as it was. */
  const save = async (fn: () => Promise<unknown>, done: string, undo: () => void) => {
    setSaving(true); setSaved(false);
    try {
      await fn();
      toast.success(done);
      setSaved(true);
      if (savedTimer.current) clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSaved(false), 1800);
      refresh(() => router.refresh());
    } catch (e) {
      toast.error((e as Error).message);
      undo();
    } finally {
      setSaving(false);
    }
  };

  /** The warning before a busy driver or car is forced on: true to go on (also when nothing is busy), false when the admin says no. */
  const warn = async (w: { driver?: BusySpan[]; vehicle?: BusySpan[] }) => {
    const message = forceMessage(w, now);
    return message ? askConfirm({ title: "Force assign?", message, confirmLabel: "Force assign", danger: true }) : true;
  };

  const reassign = (driverId: string, vehicleId: string, forced: boolean, undo: () => void) =>
    save(() => cabsApi(`/api/cabs/rides/${r.id}/reassign`, "POST", { driverId, vehicleId, ...(forced ? { force: true } : {}) }), "Ride reassigned. The rider and the drivers were told.", undo);

  const onDriver = async (id: string) => {
    if (isPending) { setPickDriver(id); if (!id && !queue) setPickVehicle(""); return; }
    if (!id || id === current) return;
    if (!r.vehicleId) { toast.error("This ride has no vehicle on record. Choose one in its details first."); return; }
    const forced = driverBusy(id);
    if (forced && !(await warn({ driver: busy.drivers[id] }))) return;
    setChosen({ over: current, id });
    void reassign(id, r.vehicleId, forced, () => setChosen(null));
  };
  const onVehicleInDetails = async (id: string) => {
    if (!id || !current || id === r.vehicleId) return;
    const forced = vehicleBusy(id);
    if (forced && !(await warn({ vehicle: busy.vehicles[id] }))) return;
    void reassign(current, id, forced, () => {});
  };
  const confirm = async () => {
    const w = { driver: driverBusy(pickDriver) ? busy.drivers[pickDriver] : undefined, vehicle: vehicleBusy(pickVehicle) ? busy.vehicles[pickVehicle] : undefined };
    const forced = canForce && !!(w.driver || w.vehicle);
    if (forced && !(await warn(w))) return;
    await save(() => cabsApi(`/api/cabs/rides/${r.id}/assign`, "POST", { driverId: pickDriver, vehicleId: pickVehicle, ...(forced ? { force: true } : {}) }), "Ride assigned", () => {});
  };
  /** Force assign on or off; off puts back a busy pick that was only possible while it was on. */
  const toggleForce = () => {
    if (force) { if (driverBusy(pickDriver)) setPickDriver(""); if (vehicleBusy(pickVehicle)) setPickVehicle(""); }
    setForce(!force);
  };

  const vehicleLabel = (v: VehicleOption) => {
    const spans = vehicleBusy(v.id) ? busy.vehicles[v.id] : undefined;
    const seats = `${v.capacity} ${v.capacity === 1 ? "seat" : "seats"}`;
    return `${v.numberPlate} · ${v.model} (${spans ? busyText(spans, now) : seats}${v.capacity < r.passengers ? ", too small" : ""})`;
  };
  const vehicleOptions = (placeholder: string, currentId: string | null) => (
    <>
      <option value="" disabled={!!currentId}>{placeholder}</option>
      {vehicles.map((v) => <option key={v.id} value={v.id} disabled={v.capacity < r.passengers || (vehicleBusy(v.id) && !force)} data-busy={vehicleBusy(v.id) || undefined}>{vehicleLabel(v)}</option>)}
    </>
  );
  const ready = isPending && !!pickDriver && !!pickVehicle;
  const day = new Date(Date.parse(r.scheduledFor) + 5.5 * 3600_000).toISOString().slice(0, 10);

  return (
    <tbody className="ride-group" data-open={open ? "true" : undefined}>
      <tr className={r.expired ? "ride-row ride-expired" : "ride-row"} data-ride={r.id} data-expired={r.expired ? "true" : undefined}>
        <td className="ride-sticky">
          <button type="button" className="ride-name" aria-expanded={open} aria-controls={`ride-detail-${r.id}`} title="Show the ride's details" onClick={onToggle}>
            <ChevronRight size={14} className="ride-chevron shrink-0" aria-hidden /><span className="truncate">{r.requestedByName}</span>
          </button>
        </td>
        <td className="whitespace-nowrap"><span className="ride-when">{when.main}</span>{when.sub && <span className="block text-xs text-muted">{when.sub}</span>}{queue && <span className="block text-xs font-semibold text-[#b45309]" data-waiting>Waiting {waitingText(r.createdAt, now)}</span>}{r.expired && !readOnly && <span className="ride-expired-badge" data-expired-badge>Expired</span>}</td>
        <td className="ride-where" title={route.full}>{route.short}</td>
        <td className="whitespace-nowrap">{back ?? <span className="text-muted">—</span>}</td>
        {readOnly ? <td className="whitespace-nowrap" data-driver-cell>{r.driverName ?? <span className="text-muted">Not assigned</span>}</td> : <td className="ride-driver" data-driver-cell>
          <div className="flex items-center gap-1.5">
            <select className="ride-select" data-driver-select aria-label={`Driver for ${r.requestedByName}'s ride`} value={shownDriver} disabled={!editable || saving}
              onChange={(e) => void onDriver(e.target.value)}>
              <option value="" disabled={!isPending}>{editable || isPending ? "Select driver…" : "Not assigned"}</option>
              {offered.map((d) => <option key={d.id} value={d.id} disabled={driverBusy(d.id) && !force} data-busy={driverBusy(d.id) || undefined}>
                {d.name}{d.id === current && !drivers.some((x) => x.id === d.id) ? " (not available now)" : ""}{driverBusy(d.id) ? ` (${busyText(busy.drivers[d.id], now)})` : ""}</option>)}
            </select>
            {!queue && <span className="ride-save" role="status" aria-live="polite">
              {saving ? <Loader2 size={15} className="animate-spin text-muted" aria-label="Saving" data-saving /> : saved ? <Check size={15} className="text-brand-green-text" aria-label="Saved" data-saved /> : null}
            </span>}
          </div>
          {editable && isPending && pickDriver && !queue && (
            <select className="ride-select mt-1.5" data-vehicle-select aria-label={`Vehicle for ${r.requestedByName}'s ride`} value={pickVehicle} disabled={saving}
              onChange={(e) => setPickVehicle(e.target.value)}>
              {vehicleOptions("Select vehicle…", null)}
            </select>
          )}
          {anyBusy && (
            <button type="button" className="ride-force" data-force-toggle aria-pressed={force} onClick={toggleForce}
              title="A driver or vehicle with another ride at that time is greyed out. Force assign lets an admin choose one anyway, after a warning.">
              <ShieldAlert size={12} aria-hidden /> {force ? "Force assign: on" : "Force assign"}
            </button>
          )}
        </td>}
        {queue && (
          <td className="ride-vehicle" data-vehicle-cell>
            <select className="ride-select" data-vehicle-select aria-label={`Vehicle for ${r.requestedByName}'s ride`} value={pickVehicle} disabled={!editable || saving}
              onChange={(e) => setPickVehicle(e.target.value)}>
              {vehicleOptions("Select vehicle…", null)}
            </select>
          </td>
        )}
        {trips && <td><span className="ride-status"><StatusBadge status={r.status} /></span></td>}
        {readOnly && <td data-status-cell>{r.expired ? <span className="ride-state-badge" data-expired-badge>Expired</span> : <StatusBadge status={r.status} />}</td>}
        {readOnly && (
          <td className="ride-actions"><div className="flex justify-end">
            {!r.expired && (
              <button type="button" className="ride-btn ride-btn-cancel" disabled={saving} onClick={() => onReject(r)} data-cancel-ride
                title="Cancel this ride, with a reason the rider is told; the driver and the vehicle are free again"><X size={14} aria-hidden /> Cancel</button>
            )}
          </div></td>
        )}
        {queue && (
          <td className="ride-actions"><div className="flex justify-end gap-1.5">
            <button type="button" className="ride-btn ride-btn-assign" disabled={!ready || saving || r.expired} onClick={() => void confirm()} data-saving={saving || undefined}
              title={r.expired ? "Its pickup time has passed" : ready ? "Assign this driver and vehicle" : "Choose a driver and a vehicle first"}>
              {saving ? <><Loader2 size={13} className="animate-spin" aria-hidden /> Assigning…</> : "Assign"}</button>
            <button type="button" className="ride-btn ride-btn-cancel" disabled={saving} onClick={() => onReject(r)} title="Cancel this ride, with a reason the rider is told">Cancel</button>
          </div></td>
        )}
        {trips && (
          <td className="ride-actions"><div className="flex justify-end gap-1.5">
            {(isPending || r.status === "assigned") && (
              r.status === "assigned"
                ? <button type="button" className="ride-act ride-act-ok" disabled data-confirmed aria-label="Ride confirmed" title="Confirmed: a driver and a vehicle are assigned"><Check size={16} aria-hidden /></button>
                : <button type="button" className="ride-act ride-act-ok" disabled={!ready || saving || r.expired} onClick={() => void confirm()} aria-label="Confirm ride"
                  title={r.expired ? "Its pickup time has passed" : ready ? "Confirm: assign this driver and vehicle" : "Choose a driver and a vehicle first"}><Check size={16} aria-hidden /></button>
            )}
            {(isPending || r.status === "assigned") && (
              <button type="button" className="ride-act ride-act-reject" disabled={saving} onClick={() => onReject(r)} aria-label="Reject ride" title="Reject this ride: it is cancelled, with a reason the rider is told"><X size={16} aria-hidden /></button>
            )}
          </div></td>
        )}
      </tr>
      {open && (
        <tr className="ride-detail-row" data-ride-detail={r.id}>
          <td colSpan={cols}>
            <div className="ride-detail" id={`ride-detail-${r.id}`} role="region" aria-label={`Details of ${r.requestedByName}'s ride`}>
              <dl className="ride-dl">
                <Item label="Pickup">{r.pickup}</Item>
                <Item label="Drop-off">{r.dropoff}</Item>
                <Item label="Stops, in order">{r.stops.length ? <ol className="list-decimal pl-4">{r.stops.map((s, i) => <li key={i}>{s.text}</li>)}</ol> : <span className="text-muted">None</span>}</Item>
                <Item label="Passengers">{r.passengers}</Item>
                <Item label="When">{whenText(r)}</Item>
                <Item label="Return">{back ? `${back} (the last day of the trip)` : <span className="text-muted">One way</span>}</Item>
                <Item label="Driver">{r.driverName ?? <span className="text-muted">Not assigned yet</span>}</Item>
                <Item label="Vehicle">
                  {trips && editable && r.status === "assigned" ? (
                    <span className="flex items-center gap-1.5">
                      <select className="ride-select" data-vehicle-detail aria-label={`Change the vehicle of ${r.requestedByName}'s ride`} value={r.vehicleId ?? ""} disabled={saving}
                        onChange={(e) => void onVehicleInDetails(e.target.value)}>
                        {vehicleOptions("Select vehicle…", r.vehicleId ?? null)}
                      </select>
                    </span>
                  ) : r.vehiclePlate ? `${r.vehiclePlate}${r.vehicleModel ? ` (${r.vehicleModel})` : ""}` : <span className="text-muted">Not assigned yet</span>}
                </Item>
                <Item label="Requested by">{r.requestedByName}{r.requestedByBranch ? ` · ${r.requestedByBranch}` : ""}</Item>
                <Item label="Booked on">{formatIST(r.createdAt)}</Item>
                <Item label="Status"><StatusBadge status={r.status} />{r.expired && <><span className="ride-expired-badge ml-2">Expired</span><span className="mt-1 block text-xs text-muted">Its pickup time has passed and it was never started.</span></>}</Item>
                {(otp || (r.status === "assigned" && trips)) && (
                  <Item label="OTP (the rider shows it to the driver)">
                    {otp ? <span className={`inline-block rounded-pill px-2.5 py-0.5 text-xs font-semibold ${otp[1]}`} data-otp-state={r.otpState}>{otp[0]}</span>
                      : <span>{r.hasOtp ? "Made when the ride was assigned" : "None (the ride starts without one)"}</span>}
                    {r.otpState === "active" && r.otpExpiresAt && <span className="mt-1 block text-xs text-muted">The rider&apos;s OTP works until {formatIST(r.otpExpiresAt)}.</span>}
                    <span className="mt-1 block text-xs text-muted">Only the rider sees the code, on My Rides.</span>
                    {readOnly && (r.otpState === "locked" || r.otpState === "expired") && (
                      <Link href={`/cabs/admin/trips?status=assigned&from=${day}&to=${day}`} className="mt-1 block text-xs font-semibold text-primary" data-new-otp-link>Make a new OTP in All Trips →</Link>
                    )}
                    {canNewOtp && (
                      <button type="button" className="btn btn-ghost btn-sm mt-2" disabled={saving} title="Make a new OTP: the rider sees it on My Rides"
                        onClick={() => void save(() => cabsApi(`/api/cabs/rides/${r.id}/otp/reset`, "POST"), "New OTP made. The rider sees it on My Rides.", () => {})}><KeyRound size={14} aria-hidden /> New OTP</button>
                    )}
                  </Item>
                )}
                <Item label="Notes" wide>{r.notes ? <span className="whitespace-pre-wrap">{r.notes}</span> : <span className="text-muted">None</span>}</Item>
                {r.status === "cancelled" && r.cancelReason && <Item label="Cancelled" wide>{r.cancelledByName ? `by ${r.cancelledByName}: ` : ""}{r.cancelReason}</Item>}
              </dl>
            </div>
          </td>
        </tr>
      )}
    </tbody>
  );
}
