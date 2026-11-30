import { driverOpenRides } from "@/lib/cabs/bookings";
import { ok, route } from "@/lib/cabs/guard";

export const dynamic = "force-dynamic";

/**
 * The signed-in driver's rides still to do (assigned or under way), for the driver app's check every 30 seconds: a new id there is a ride
 * the office has just given them. A Cabs admin who is not a driver gets an empty list.
 */
export const GET = route({ roles: ["cab_driver"] }, async ({ user }) =>
  ok({ rides: user.driverId ? await driverOpenRides(user.driverId) : [], at: new Date().toISOString() }));
