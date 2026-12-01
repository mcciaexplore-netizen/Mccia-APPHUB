"use client";

import { useEffect, useState } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { Modal } from "@/components/Modal";
import { formatIST } from "@/lib/format";
import { NO_BUSY, busyText, forceMessage, type RideBusy } from "@/lib/cabs/busy";
import type { RideView } from "./RideCard";

export type DriverOption = { id: string; name: string };
export type VehicleOption = { id: string; numberPlate: string; model: string; capacity: number };

/**
 * Choose an available driver and an active vehicle for a pending ride (or, with `reassign`, a new driver and/or vehicle for an assigned
 * one: it opens on the current pair, and the current driver stays on offer even when they are not marked available): drivers have no car of their own, so every active car is offered,
 * with its seats. A driver or car with another ride that overlaps this one (2 hours either side; every day of a multi-day trip) is greyed out and
 * says when ("Busy 28 Nov–1 Dec"), and a car with fewer seats than passengers says "too small"; neither can be chosen. For an emergency an admin can
 * tick "Force assign": the busy ones can then be chosen, after a warning that names the other ride (the server logs that it was forced).
 */
export function AssignDialog({ ride, drivers: offered, vehicles, pending, onAssign, onClose, reassign = false }: {
  ride: RideView; drivers: DriverOption[]; vehicles: VehicleOption[]; pending: boolean; onAssign: (v: { driverId: string; vehicleId: string; force?: boolean }) => void; onClose: () => void;
  reassign?: boolean;
}) {
  const askConfirm = useConfirm();
  const [now] = useState(() => Date.now());
  const current = reassign && ride.driverId ? ride.driverId : null;
  const drivers = current && !offered.some((d) => d.id === current) ? [{ id: current, name: ride.driverName ?? "Current driver" }, ...offered] : offered;
  const [driverId, setDriverId] = useState(reassign ? (ride.driverId ?? "") : "");
  const [vehicleId, setVehicleId] = useState(reassign ? (ride.vehicleId ?? "") : "");
  const [force, setForce] = useState(false);
  const unchanged = reassign && driverId === (ride.driverId ?? "") && vehicleId === (ride.vehicleId ?? "");
  // Who is busy at this ride's time, and with which ride, asked for when the dialog opens.
  const [busy, setBusy] = useState<RideBusy>(NO_BUSY);
  useEffect(() => {
    let live = true;
    fetch(`/api/cabs/rides/${ride.id}/conflicts`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (live && d?.busy) setBusy(d.busy as RideBusy);
    }).catch(() => { /* the server still refuses a busy one */ });
    return () => { live = false; };
  }, [ride.id]);
  // The ride's own driver and car are "busy" only with this ride, which does not count when reassigning (the server leaves it out too).
  const driverBusy = (id: string) => !!busy.drivers[id]?.length && !(reassign && id === ride.driverId);
  const vehicleBusy = (id: string) => !!busy.vehicles[id]?.length && !(reassign && id === ride.vehicleId);
  const anyBusy = drivers.some((d) => driverBusy(d.id)) || vehicles.some((v) => vehicleBusy(v.id));
  const vehicleLabel = (v: VehicleOption) => {
    const seats = `${v.capacity} ${v.capacity === 1 ? "seat" : "seats"}`;
    return `${v.numberPlate} · ${v.model} (${vehicleBusy(v.id) ? busyText(busy.vehicles[v.id], now) : seats}${v.capacity < ride.passengers ? ", too small" : ""})${reassign && v.id === ride.vehicleId ? " (current)" : ""}`;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const message = forceMessage({ driver: driverBusy(driverId) ? busy.drivers[driverId] : undefined, vehicle: vehicleBusy(vehicleId) ? busy.vehicles[vehicleId] : undefined }, now);
    if (!message) { onAssign({ driverId, vehicleId }); return; }
    if (await askConfirm({ title: "Force assign?", message, confirmLabel: "Force assign", danger: true })) onAssign({ driverId, vehicleId, force: true });
  };
  const toggleForce = (on: boolean) => {
    setForce(on);
    if (!on) { if (driverBusy(driverId)) setDriverId(""); if (vehicleBusy(vehicleId)) setVehicleId(""); }
  };

  return (
    <Modal title={reassign ? "Reassign driver or vehicle" : "Assign driver and vehicle"} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        <p className="text-sm text-muted"><b className="text-ink">{ride.pickup} → {ride.dropoff}</b><br />{formatIST(ride.scheduledFor)} · {ride.requestedByName} · {ride.passengers} {ride.passengers === 1 ? "passenger" : "passengers"}</p>
        <label className="block"><span className="label-xs mb-1.5 block">Driver</span>
          <select className="input" name="driverId" value={driverId} onChange={(e) => setDriverId(e.target.value)} required autoFocus>
            <option value="">Choose an available driver</option>
            {drivers.map((d) => <option key={d.id} value={d.id} disabled={driverBusy(d.id) && !force} className={driverBusy(d.id) ? "text-brand-red" : undefined} data-busy={driverBusy(d.id) || undefined}>
              {d.name}{d.id === current ? " (current)" : ""}{driverBusy(d.id) ? ` (${busyText(busy.drivers[d.id], now)})` : ""}</option>)}
          </select></label>
        {drivers.length === 0 && <p className="text-xs text-brand-red">No driver is available. Mark one available on the Drivers page.</p>}
        <label className="block"><span className="label-xs mb-1.5 block">Vehicle</span>
          <select className="input" name="vehicleId" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required>
            <option value="">Choose an active vehicle</option>
            {vehicles.map((v) => {
              const small = v.capacity < ride.passengers;
              return <option key={v.id} value={v.id} disabled={small || (vehicleBusy(v.id) && !force)} className={vehicleBusy(v.id) || small ? "text-brand-red" : undefined}
                data-busy={vehicleBusy(v.id) || undefined} data-small={small || undefined}>{vehicleLabel(v)}</option>;
            })}
          </select></label>
        {vehicles.length === 0 && <p className="text-xs text-brand-red">No vehicle is active. Add or reactivate one on the Vehicles page.</p>}
        {anyBusy && (
          <>
            <p className="text-xs font-semibold text-brand-red" data-busy-note>
              {[drivers.filter((d) => driverBusy(d.id)).map((d) => `${d.name}: ${busyText(busy.drivers[d.id], now)}`), vehicles.filter((v) => vehicleBusy(v.id)).map((v) => `${v.numberPlate}: ${busyText(busy.vehicles[v.id], now)}`)].flat().join(" · ")}
            </p>
            <label className="flex items-start gap-2 text-xs text-muted" data-force-label>
              <input type="checkbox" className="mt-0.5" checked={force} onChange={(e) => toggleForce(e.target.checked)} data-force-assign />
              <span><b className="text-brand-red">Force assign</b> (emergency): let me choose a busy driver or vehicle anyway. I will be asked to confirm.</span>
            </label>
          </>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
          {reassign && <p className="mr-auto self-center text-xs text-muted">The rider, the old driver and the new driver are told. The rider&apos;s OTP stays the same.</p>}
          <button className="btn btn-primary btn-sm" disabled={pending || !driverId || !vehicleId || unchanged}>{reassign ? "Reassign" : "Assign"}</button>
        </div>
      </form>
    </Modal>
  );
}
