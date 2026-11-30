import { AdminRidesView } from "@/components/cabs/AdminRidesView";
import { rideView } from "@/components/cabs/RideCard";
import { availableDrivers, upcomingRides } from "@/lib/cabs/bookings";
import { requireAdminPage } from "@/lib/cabs/guard";
import { serverNow } from "@/lib/cabs/validation";
import { activeVehicles } from "@/lib/cabs/vehicles";

export const metadata = { title: "Upcoming Rides · Cabs Admin · MCCIA App Hub" };

/**
 * Upcoming Rides: assigned rides, soonest first, one line each (name, when, where, return, driver); press the name for the full details, with
 * the car and where the rider's OTP stands. They start when the driver enters the OTP.
 */
export default async function UpcomingPage() {
  await requireAdminPage();
  const [rides, drivers, vehicles] = await Promise.all([upcomingRides(), availableDrivers(), activeVehicles()]);
  return (
    <div className="page-enter space-y-5">
      <div><h1 className="text-2xl">Upcoming Rides</h1><p className="text-sm text-muted">{rides.length} assigned {rides.length === 1 ? "ride" : "rides"}, soonest first. Each starts when its driver enters the rider&apos;s OTP. Press a name for the details.</p></div>
      <AdminRidesView variant="upcoming" now={serverNow()} drivers={drivers} vehicles={vehicles} empty="No ride is assigned and waiting to start."
        rides={rides.map((r) => ({ ...rideView(r), otpState: r.otpState, otpExpiresAt: r.otpExpiresAt?.toISOString() ?? null }))} />
    </div>
  );
}
