import { AdminRidesView } from "@/components/cabs/AdminRidesView";
import { rideView } from "@/components/cabs/RideCard";
import { RideDateFilter } from "@/components/cabs/RideListControls";
import { upcomingRides } from "@/lib/cabs/bookings";
import { requireAdminPage } from "@/lib/cabs/guard";
import { dayParam, firstParam, isExpired, orderRides, parseSort } from "@/lib/cabs/ride-order";
import { serverNow } from "@/lib/cabs/validation";

export const metadata = { title: "Upcoming Rides · Cabs Admin · MCCIA App Hub" };

/**
 * Upcoming Rides: assigned rides, one line each (name, when, where, return, driver, status); press the name for the full details, with the car and where the
 * rider's OTP stands. The one button is a red Cancel (with a reason the rider is told); All Trips changes a ride's driver or vehicle. They start when the driver enters the OTP. Between two days if asked (From / To, in the address). Rides still to come are first,
 * soonest at the top; a ride whose pickup time has passed without being started is "expired": grey, last (lib/cabs/ride-order.ts). The toggle turns
 * the dates round.
 */
export default async function UpcomingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const from = dayParam(firstParam(sp.from));
  const to = dayParam(firstParam(sp.to));
  const sort = parseSort(firstParam(sp.sort));
  const now = serverNow();
  const found = await upcomingRides({ from, to });
  const rides = orderRides(found, now, sort);
  const expired = rides.filter((r) => isExpired(r, now)).length;
  const filtered = !!(from || to);
  return (
    <div className="page-enter space-y-5">
      <div>
        <h1 className="text-2xl">Upcoming Rides</h1>
        <p className="text-sm text-muted">
          {rides.length} assigned {rides.length === 1 ? "ride" : "rides"}{filtered ? " match" : ""}{sort === "asc" ? ", soonest first" : ", furthest ahead first"}.
          {expired > 0 && ` ${expired} ${expired === 1 ? "is" : "are"} past ${expired === 1 ? "its" : "their"} pickup time (grey, at the bottom).`}
          {" "}Each starts when its driver enters the rider&apos;s OTP. Cancel a ride here; to change a driver or a vehicle, or to make a new OTP, use All Trips. Press a name for the details.
        </p>
      </div>
      <RideDateFilter path="/cabs/admin/upcoming" from={from} to={to} sort={sort} />
      {from && to && from > to && <p className="text-sm font-semibold text-brand-red" role="alert" data-range-problem>The From day is after the To day, so no ride can match.</p>}
      <AdminRidesView variant="upcoming" now={now} drivers={[]} vehicles={[]} empty={filtered ? "No assigned ride in these days." : "No ride is assigned and waiting to start."}
        rides={rides.map((r) => ({ ...rideView(r), otpState: r.otpState, otpExpiresAt: r.otpExpiresAt?.toISOString() ?? null, expired: isExpired(r, now) }))} />
    </div>
  );
}
