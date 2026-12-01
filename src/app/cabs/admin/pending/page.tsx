import { AdminRidesView } from "@/components/cabs/AdminRidesView";
import { rideView } from "@/components/cabs/RideCard";
import { availableDrivers, pendingRides, rideBusy } from "@/lib/cabs/bookings";
import { requireAdminPage } from "@/lib/cabs/guard";
import { isExpired } from "@/lib/cabs/ride-order";
import { serverNow } from "@/lib/cabs/validation";
import { activeVehicles } from "@/lib/cabs/vehicles";

export const metadata = { title: "Pending Requests · Cabs Admin · MCCIA App Hub" };

/**
 * Pending Requests: rides waiting for a driver, the longest-waiting first, in the same compact table as Upcoming Rides. Choose a driver (and then a
 * vehicle) in the row and press the green Assign, or the red Cancel (with a reason the rider is told). A driver or vehicle with another ride that
 * overlaps is greyed out with its days and can't be chosen here (All Trips has Force assign for an emergency).
 */
export default async function PendingPage() {
  await requireAdminPage();
  const now = serverNow();
  const [rides, drivers, vehicles] = await Promise.all([pendingRides(), availableDrivers(), activeVehicles()]);
  const busy = await rideBusy(rides.filter((r) => !isExpired(r, now)).map((r) => r.id));
  return (
    <div className="page-enter space-y-5">
      <div>
        <h1 className="text-2xl">Pending Requests</h1>
        <p className="text-sm text-muted">{rides.length} {rides.length === 1 ? "ride is" : "rides are"} waiting for a driver, the longest-waiting first. Choose a driver and a vehicle, then press Assign. Press a name for the details.</p>
      </div>
      <AdminRidesView variant="pending" now={now} busy={busy} drivers={drivers} vehicles={vehicles} empty="No ride is waiting for a driver."
        rides={rides.map((r) => ({ ...rideView(r), expired: isExpired(r, now) }))} />
    </div>
  );
}
