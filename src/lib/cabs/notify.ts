import "server-only";
import { formatIST } from "@/lib/format";
import { escapeHtml, sendMail } from "@/lib/mail";
import { notifyUsers } from "@/lib/notifications";
import { siteUrl } from "@/lib/site-url";
import { cabAdminRecipients, hubUserIdByEmail } from "./host-adapter";

/**
 * What the Cab Booking module tells people: a row in the hub's bell (notifyUsers) and an email (sendMail). Neither can fail the action
 * that caused it: both never throw, and the email is skipped when SMTP is not set up. A driver has no hub account of their own here: their
 * bell notice goes to the hub account with their email, if there is one, and the email is sent either way (it is how a driver without a hub
 * account hears of a ride). An email that cannot go is said in the server log (the reason, never the address or the contents).
 */

export type RideFacts = { id: string; pickup: string; dropoff: string; scheduledFor: Date };
type Person = { userId: string | null; email: string };
/** `email: false`: the bell only (the admins' "new request" notices). `subject`: the email's subject when it differs from the bell's title. */
type Notice = { to: Person; event: string; title: string; body: string; link: string; email?: boolean; subject?: string };
let warnedNoSmtp = false;

const when = (r: RideFacts) => formatIST(r.scheduledFor);
const route = (r: RideFacts) => `${r.pickup} → ${r.dropoff}`;

async function send(ride: RideFacts, notices: Notice[]): Promise<void> {
  if (!notices.length) return;
  await notifyUsers(notices.filter((n): n is Notice & { to: { userId: string } } => !!n.to.userId).map((n) => ({ userId: n.to.userId, kind: `cabs.${n.event}`, title: n.title, body: n.body, link: n.link, dedupeKey: `cabs:${ride.id}:${n.event}:${n.to.userId}` })));
  let base = "";
  try { base = siteUrl(); } catch { /* no APP_BASE_URL: the email goes without a link */ }
  const results = await Promise.all(notices.filter((n) => n.to.email && n.email !== false).map(async (n) => ({ event: n.event, result: await sendMail(n.to.email, n.subject ?? n.title,
    `<p>${escapeHtml(n.title)}</p><p>${escapeHtml(n.body)}</p>${base ? `<p><a href="${escapeHtml(base + n.link)}">Open MCCIA Cabs</a></p>` : ""}`) })));
  for (const { event, result } of results) {
    if (result === "not_configured" && !warnedNoSmtp) { warnedNoSmtp = true; console.warn("[cabs] emails are not being sent: SMTP is not set up (SMTP_HOST and SMTP_FROM). Riders and drivers only get the hub bell, and drivers without a hub account get nothing."); }
    if (result === "failed") console.warn(`[cabs] the "${event}" email could not be sent (see the error above)`);
  }
}

/** A new request: the person who booked it is told it arrived; the Cabs admins get a bell notice to assign it (not them, if they booked it). */
export const rideReceived = async (ride: RideFacts & { passengers?: number }, requester: Person & { name?: string }) => {
  const admins = (await cabAdminRecipients()).filter((a) => a.userId !== requester.userId);
  await send(ride, [
    { to: requester, event: "created", title: "Your ride request has been received", body: `${route(ride)}, ${when(ride)}. You'll hear again once a driver and car are assigned.`, link: "/cabs/rides" },
    ...admins.map((a): Notice => ({ to: a, event: "requested", email: false, title: `New ride request${requester.name ? ` from ${requester.name}` : ""}: ${route(ride)}`,
      body: `${when(ride)}${ride.passengers && ride.passengers > 1 ? `, ${ride.passengers} passengers` : ""}. Assign a driver and a car.`, link: "/cabs/admin/pending" })),
  ]);
};

/**
 * A driver asked for a login OTP on /cabs/driver-login: the Cabs admins get a bell notice to make one (Cabs Admin → Drivers → Get Login
 * OTP). Asking again within `minutes` is the same notice, so the sign-in page cannot flood the admins.
 */
export async function driverAccessRequested(driver: { id: string; name: string; phone: string }, minutes: number): Promise<void> {
  const bucket = Math.floor(Date.now() / (minutes * 60_000));
  await notifyUsers((await cabAdminRecipients()).map((a) => ({
    userId: a.userId, kind: "cabs.driver-access", title: `Driver ${driver.name} is requesting a login OTP.`,
    body: `Go to Cabs Admin → Drivers to generate one. Phone: ${driver.phone}.`, link: "/cabs/admin/drivers",
    dedupeKey: `cabs:driver-access:${driver.id}:${bucket}:${a.userId}`,
  })));
}

/**
 * A driver, as cab_drivers knows them: their bell goes to the hub account with their email, if any, and the email to that address. A driver
 * with no email gets neither (said in the server log).
 */
export const driverPerson = async (email: string | null): Promise<Person> => {
  if (!email) { console.info("[cabs] Driver has no email, skipping email notification"); return { userId: null, email: "" }; }
  return { userId: await hubUserIdByEmail(email), email };
};

/** What a driver is told about a ride given to them: on the bell "New ride assigned: pickup → drop", by email with the subject "New ride assigned". */
const newRideForDriver = (ride: RideFacts, driver: Person, rider: string, passengers: number, plate: string, event: string): Notice => ({
  to: driver, event, title: `New ride assigned: ${route(ride)}`, subject: "New ride assigned", link: "/cabs/driver",
  body: `Pickup: ${ride.pickup}. Drop: ${ride.dropoff}. Time: ${when(ride)}. Passenger: ${rider}${passengers > 1 ? ` (${passengers} people)` : ""}. Vehicle: ${plate}.`,
});

export const rideAssigned = (ride: RideFacts, requester: Person & { name: string }, driver: Person & { name: string }, vehicle: { plate: string; model: string }, passengers = 1) => send(ride, [
  { to: requester, event: "assigned", title: "Your ride is confirmed", body: `Driver: ${driver.name}, Vehicle: ${vehicle.plate} (${vehicle.model}). ${route(ride)}, ${when(ride)}. Your OTP for the driver is on My Rides.`, link: "/cabs/rides" },
  newRideForDriver(ride, driver, requester.name, passengers, vehicle.plate, "assigned-driver"),
]);

/**
 * An admin changed an assigned ride's driver and/or vehicle. The rider hears who now drives (or which car); the old driver that the ride
 * was taken off them; the new driver that it is theirs. Only the vehicle changed: the rider and the same driver hear of the car. Each
 * reassignment is its own notice (dedupe keys carry the time), so a second change is not swallowed.
 */
export const rideReassigned = (
  ride: RideFacts,
  requester: Person & { name: string },
  c: { driverChanged: boolean; newDriver: Person & { name: string }; oldDriver: Person | null; vehicle: { plate: string; model: string }; passengers: number },
) => {
  const stamp = Date.now();
  return send(ride, [
    c.driverChanged
      ? { to: requester, event: `reassigned-${stamp}`, title: `Your driver has been updated: ${c.newDriver.name}`, body: `Vehicle: ${c.vehicle.plate} (${c.vehicle.model}). ${route(ride)}, ${when(ride)}. Your OTP stays the same.`, link: "/cabs/rides" }
      : { to: requester, event: `reassigned-${stamp}`, title: `Your car has been updated: ${c.vehicle.plate}`, body: `${c.vehicle.model}, with ${c.newDriver.name}. ${route(ride)}, ${when(ride)}. Your OTP stays the same.`, link: "/cabs/rides" },
    ...(c.driverChanged
      ? [
          ...(c.oldDriver ? [{ to: c.oldDriver, event: `unassigned-driver-${stamp}`, title: "Your ride has been reassigned", body: `${route(ride)}, ${when(ride)} is now with another driver. You do not need to do it.`, link: "/cabs/driver" }] : []),
          newRideForDriver(ride, c.newDriver, requester.name, c.passengers, c.vehicle.plate, `assigned-driver-${stamp}`),
        ]
      : [{ to: c.newDriver, event: `vehicle-changed-${stamp}`, title: `Vehicle changed for your ride: ${c.vehicle.plate}`, body: `${route(ride)}, ${when(ride)}. Take ${c.vehicle.plate} (${c.vehicle.model}).`, link: "/cabs/driver" }]),
  ]);
};

export const rideCompleted = (ride: RideFacts, requester: Person) => send(ride, [
  { to: requester, event: "completed", title: "Your ride is complete", body: `${route(ride)}.`, link: "/cabs/rides" },
]);

/** Cancelled by an admin: the person who booked it is told why, and the driver too when one had been assigned. */
export const rideCancelledByAdmin = (ride: RideFacts, requester: Person, reason: string, driver: Person | null) => send(ride, [
  { to: requester, event: "cancelled", title: `Your ride was cancelled: ${reason}`, body: `${route(ride)}, ${when(ride)}.`, link: "/cabs/rides" },
  ...(driver ? [{ to: driver, event: "cancelled-driver", title: "A ride assigned to you was cancelled", body: `${route(ride)}, ${when(ride)}. Reason: ${reason}`, link: "/cabs/driver" }] : []),
]);
