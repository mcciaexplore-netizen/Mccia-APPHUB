import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { writeCabAudit } from "./audit";
import type { BusySpan, RideBusy } from "./busy";
import type { RideStatus } from "./cabs.manifest";
import { CabsError } from "./errors";
import type { CabUser } from "./host-adapter";
import { driverPerson, rideAssigned, rideCancelledByAdmin, rideCompleted, rideReassigned, rideReceived } from "./notify";
import { newOtp } from "./otp";
import { OTP_MAX_ATTEMPTS, num } from "./otp-rules";
import type { RideInput } from "./validation";

/**
 * Rides. Every change of status is ONE conditional statement (the production driver has no transactions), so two people acting at once
 * cannot both succeed: assign only from pending, start only from assigned, complete only from in_progress, cancel only from pending
 * (the person who booked it) or pending/assigned (an admin). When nothing changed, a second read says why.
 * Assigning also makes the ride's OTP in the same statement; a ride with an OTP starts only when its driver enters it (otp.ts).
 */

type Actor = Pick<CabUser, "id" | "name">;
const rows = <T,>(res: unknown) => (res as { rows: T[] }).rows;

export type RideRow = {
  id: string; requestedById: string; requestedByName: string; requestedByEmail: string; requestedByBranch: string | null;
  driverId: string | null; driverName: string | null; vehicleId: string | null; vehiclePlate: string | null; vehicleModel: string | null;
  pickup: string; dropoff: string; scheduledFor: Date; status: RideStatus; notes: string | null;
  pickupLat: number | null; pickupLng: number | null; dropoffLat: number | null; dropoffLng: number | null; otpVerifiedAt: Date | null;
  passengers: number; tripType: "now" | "scheduled" | "multiday"; endsAt: Date | null; stops: { text: string; lat: number | null; lng: number | null }[];
  /** Whether the ride has an OTP (rides assigned before OTPs existed have none and start with Start Ride). */
  hasOtp: boolean;
  /** The code itself, and whether it can still be used: only on the rider's own lists (withOtp), never anyone else's. */
  otp?: { code: string; usable: boolean } | null;
  assignedAt: Date | null; startedAt: Date | null; completedAt: Date | null; cancelledAt: Date | null; cancelledByName: string | null; cancelReason: string | null; createdAt: Date;
};

const date = (v: unknown) => (v == null ? null : new Date(v as string));
const toRide = (x: Record<string, unknown>): RideRow => ({
  id: String(x.id), requestedById: String(x.requested_by_id), requestedByName: String(x.requested_by_name), requestedByEmail: String(x.requested_by_email),
  requestedByBranch: (x.requested_by_branch as string) ?? null, driverId: (x.driver_id as string) ?? null, driverName: (x.driver_name as string) ?? null,
  vehicleId: (x.vehicle_id as string) ?? null, vehiclePlate: (x.vehicle_plate as string) ?? null, vehicleModel: (x.vehicle_model as string) ?? null,
  pickup: String(x.pickup), dropoff: String(x.dropoff), scheduledFor: new Date(x.scheduled_for as string), status: x.status as RideStatus, notes: (x.notes as string) ?? null,
  pickupLat: num(x.pickup_lat), pickupLng: num(x.pickup_lng), dropoffLat: num(x.dropoff_lat), dropoffLng: num(x.dropoff_lng), otpVerifiedAt: date(x.otp_verified_at), hasOtp: !!x.has_otp,
  passengers: Number(x.passengers ?? 1), tripType: ((x.trip_type as string) ?? "scheduled") as RideRow["tripType"], endsAt: date(x.ends_at),
  stops: Array.isArray(x.stops) ? (x.stops as RideRow["stops"]) : typeof x.stops === "string" ? (JSON.parse(x.stops) as RideRow["stops"]) : [],
  ...(x.otp_code !== undefined ? { otp: x.otp_code ? { code: String(x.otp_code), usable: !!x.otp_usable } : null } : {}),
  assignedAt: date(x.assigned_at), startedAt: date(x.started_at), completedAt: date(x.completed_at), cancelledAt: date(x.cancelled_at),
  cancelledByName: (x.cancelled_by_name as string) ?? null, cancelReason: (x.cancel_reason as string) ?? null, createdAt: new Date(x.created_at as string),
});

const SELECT = sql`select r.*, v.model as vehicle_model, o.ride_id is not null as has_otp from cab_rides r left join cab_vehicles v on v.id = r.vehicle_id left join cab_ride_otps o on o.ride_id = r.id`;
/** The same, with the OTP code: only ever for the rider's own rides. */
const SELECT_WITH_OTP = sql`select r.*, v.model as vehicle_model, o.ride_id is not null as has_otp, o.otp as otp_code,
  (o.verified_at is null and o.attempts < ${OTP_MAX_ATTEMPTS} and o.expires_at > now()) as otp_usable
  from cab_rides r left join cab_vehicles v on v.id = r.vehicle_id left join cab_ride_otps o on o.ride_id = r.id`;
/** Rides still to happen: not finished or cancelled. */
const OPEN = sql`r.status in ('pending', 'assigned', 'in_progress')`;

export type RideFilter = {
  requestedById?: string; driverId?: string; status?: RideStatus; branch?: string;
  /** "open": still to happen, soonest first. "past": completed or cancelled, latest first. Otherwise everything, latest first. */
  scope?: "open" | "past";
  /** Whole days in India time ("YYYY-MM-DD"), both included, on the scheduled time. */
  from?: string; to?: string;
  /** Include each ride's OTP code. Only with requestedById, so it can only ever be the rider's own. */
  withOtp?: boolean;
};
const isDay = (d: string | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00+05:30`));

export async function listRides(f: RideFilter = {}, limit = 200): Promise<RideRow[]> {
  const c: SQL[] = [sql`true`];
  if (f.requestedById) c.push(sql`r.requested_by_id = ${f.requestedById}`);
  if (f.driverId) c.push(sql`r.driver_id = ${f.driverId}`);
  if (f.status) c.push(sql`r.status = ${f.status}`);
  if (f.branch) c.push(sql`r.requested_by_branch = ${f.branch}`);
  if (f.scope === "open") c.push(OPEN);
  if (f.scope === "past") c.push(sql`r.status in ('completed', 'cancelled')`);
  if (isDay(f.from)) c.push(sql`r.scheduled_for >= ${new Date(`${f.from}T00:00:00+05:30`)}`);
  if (isDay(f.to)) c.push(sql`r.scheduled_for < ${new Date(new Date(`${f.to}T00:00:00+05:30`).getTime() + 86_400_000)}`);
  const order = f.scope === "open" ? sql`r.scheduled_for asc` : sql`r.scheduled_for desc`;
  const select = f.withOtp && f.requestedById ? SELECT_WITH_OTP : SELECT;
  return rows<Record<string, unknown>>(await db.execute(sql`${select} where ${sql.join(c, sql` and `)} order by ${order}, r.created_at desc limit ${limit}`)).map(toRide);
}

/** Pending Requests: rides waiting for a driver, the longest-waiting (earliest booked) first. */
export async function pendingRides(limit = 200): Promise<RideRow[]> {
  return rows<Record<string, unknown>>(await db.execute(sql`${SELECT} where r.status = 'pending' order by r.created_at asc limit ${limit}`)).map(toRide);
}

/** Where an assigned ride's OTP stands, for the admins (never the code itself): usable until it expires, locked by wrong tries, expired, or none. */
export type OtpState = "active" | "locked" | "expired" | "none";
export type UpcomingRide = RideRow & { otpState: OtpState; otpExpiresAt: Date | null };

/**
 * Upcoming Rides: assigned rides, with where each one's OTP stands, optionally only those scheduled between two days (India time, both included).
 * Newest first here, so the limit can only ever cut the oldest rides (long past) and never one still to come; the page puts them in its own order
 * (lib/cabs/ride-order.ts).
 */
export async function upcomingRides(f: { from?: string; to?: string } = {}, limit = 500): Promise<UpcomingRide[]> {
  const c: SQL[] = [sql`r.status = 'assigned'`];
  if (isDay(f.from)) c.push(sql`r.scheduled_for >= ${new Date(`${f.from}T00:00:00+05:30`)}`);
  if (isDay(f.to)) c.push(sql`r.scheduled_for < ${new Date(new Date(`${f.to}T00:00:00+05:30`).getTime() + 86_400_000)}`);
  return rows<Record<string, unknown>>(await db.execute(sql`
    select r.*, v.model as vehicle_model, o.ride_id is not null as has_otp, o.expires_at as otp_expires_at,
      case when o.ride_id is null then 'none' when o.attempts >= ${OTP_MAX_ATTEMPTS} then 'locked' when o.expires_at <= now() then 'expired' else 'active' end as otp_state
    from cab_rides r left join cab_vehicles v on v.id = r.vehicle_id left join cab_ride_otps o on o.ride_id = r.id
    where ${sql.join(c, sql` and `)} order by r.scheduled_for desc, r.created_at desc limit ${limit}`)).map((x) => ({
    ...toRide(x), otpState: x.otp_state as OtpState, otpExpiresAt: x.otp_expires_at ? new Date(x.otp_expires_at as string) : null,
  }));
}

export async function getRide(id: string): Promise<RideRow | null> {
  const [x] = rows<Record<string, unknown>>(await db.execute(sql`${SELECT} where r.id = ${id}`));
  return x ? toRide(x) : null;
}

const subject = (r: { pickup: string; dropoff: string }) => `${r.pickup} → ${r.dropoff}`;

export async function createRide(input: RideInput, user: Pick<CabUser, "id" | "name" | "email" | "branchName">): Promise<{ id: string }> {
  const [row] = rows<{ id: string }>(await db.execute(sql`
    insert into cab_rides (requested_by_id, requested_by_name, requested_by_email, requested_by_branch, pickup, dropoff, scheduled_for, notes, pickup_lat, pickup_lng,
      dropoff_lat, dropoff_lng, trip_type, ends_at, stops, passengers)
    values (${user.id}, ${user.name}, ${user.email}, ${user.branchName}, ${input.pickup}, ${input.dropoff}, ${input.scheduledFor}, ${input.notes},
      ${input.pickupLat}, ${input.pickupLng}, ${input.dropoffLat}, ${input.dropoffLng}, ${input.tripType}, ${input.endsAt}, ${JSON.stringify(input.stops)}::jsonb, ${input.passengers})
    returning id`));
  await writeCabAudit(user, "ride_created", { rideId: row.id, subject: subject(input), details: { when: input.tripType, scheduledFor: input.scheduledFor.toISOString(), endsAt: input.endsAt?.toISOString() ?? null, stops: input.stops.length, passengers: input.passengers } });
  await rideReceived({ id: row.id, ...input }, { userId: user.id, email: user.email, name: user.name });
  return row;
}

/** Why a ride did not change: gone (404), or not in the state the change needs (409, naming the state it is in). */
async function whyNot(id: string, wanted: string, mine?: { driverId: string | null }): Promise<never> {
  const ride = await getRide(id);
  if (!ride || (mine && ride.driverId !== mine.driverId)) throw new CabsError("That ride no longer exists. Reload and try again.", 404);
  if (wanted === "assign" && ride.status !== "pending") throw new CabsError(ride.status === "cancelled" ? "This ride was cancelled." : "Ride already assigned", 409);
  throw new CabsError(`This ride is ${ride.status.replace("_", " ")}, so it can't be ${wanted === "start" ? "started" : wanted === "complete" ? "completed" : "cancelled"} now.`, 409);
}

/** How close (either side) another ride may be before a driver or vehicle counts as busy for this one. */
export const BUSY_WINDOW = sql`interval '2 hours'`;

/**
 * Where a ride ends, for working out who is busy: a multi-day trip runs through its last day (one with no last day recorded is taken as a day long),
 * any other ride is the moment it starts (the 2 hours either side stand for the time it takes). `a` is the table's alias.
 */
const SPAN_END = (a: string) => sql`case when ${sql.raw(a)}.trip_type = 'multiday' then coalesce(${sql.raw(a)}.ends_at, ${sql.raw(a)}.scheduled_for + interval '1 day')
  else coalesce(${sql.raw(a)}.ends_at, ${sql.raw(a)}.scheduled_for) end`;
/** Another ride x overlaps the ride `ride` (a CTE with its id, start and end): it starts before this one ends and ends after this one starts, 2 hours either side. */
const OVERLAPS = sql`x.scheduled_for <= ride.ends + ${BUSY_WINDOW} and ${SPAN_END("x")} >= ride.starts - ${BUSY_WINDOW}`;

/**
 * Whether a driver or vehicle (`col`) already has an assigned or running ride that overlaps the ride `ride`. A ride spans its scheduled time, through
 * to its last day for a multi-day trip, so a driver or car away on a 3-day trip is busy throughout.
 */
const busyFor = (col: "driver_id" | "vehicle_id", who: SQL) => sql`exists (
  select 1 from cab_rides x, ride where x.${sql.raw(col)} = ${who} and x.status in ('assigned', 'in_progress') and x.id <> ride.id and ${OVERLAPS})`;
/** The check an assignment must pass: not busy; or, when an admin forces it, nothing. */
const freeOf = (force: boolean | undefined, col: "driver_id" | "vehicle_id", id: string) => (force ? sql`true` : sql`not ${busyFor(col, sql`${id}::uuid`)}`);
const RIDE_SPAN = (id: string) => sql`ride as (select id, scheduled_for as starts, ${SPAN_END("cab_rides")} as ends from cab_rides where id = ${id})`;

/**
 * For each of these rides, which drivers and vehicles are busy (they have another assigned or running ride that overlaps it) and with which ride:
 * who booked it and when it starts and ends. The tables show it as "Busy 28 Nov–1 Dec" and don't offer them; the server refuses them anyway.
 */
export async function rideBusy(rideIds: string[]): Promise<Record<string, RideBusy>> {
  const out: Record<string, RideBusy> = {};
  if (rideIds.length === 0) return out;
  const list = sql.join(rideIds.map((i) => sql`${i}::uuid`), sql`, `);
  const found = rows<{ ride_id: string; id: string; who: string; status: string; driver_id: string | null; vehicle_id: string | null; starts: string | Date; ends: string | Date }>(await db.execute(sql`
    select r.id as ride_id, x.id, x.requested_by_name as who, x.status::text as status, x.driver_id, x.vehicle_id, x.scheduled_for as starts, ${SPAN_END("x")} as ends
    from cab_rides r join cab_rides x on x.id <> r.id and x.status in ('assigned', 'in_progress') and (x.driver_id is not null or x.vehicle_id is not null)
      and x.scheduled_for <= ${SPAN_END("r")} + ${BUSY_WINDOW} and ${SPAN_END("x")} >= r.scheduled_for - ${BUSY_WINDOW}
    where r.id in (${list}) order by x.scheduled_for, x.created_at`));
  for (const f of found) {
    const b = (out[f.ride_id] ??= { drivers: {}, vehicles: {} });
    const span: BusySpan = { rideId: f.id, who: f.who, start: new Date(f.starts).toISOString(), end: new Date(f.ends).toISOString(), status: f.status };
    if (f.driver_id) (b.drivers[f.driver_id] ??= []).push(span);
    if (f.vehicle_id) (b.vehicles[f.vehicle_id] ??= []).push(span);
  }
  return out;
}

/** For the audit entry of an assignment: when an admin forced it and it did override another ride, that is said (and which). */
async function forcedDetails(id: string, input: { driverId: string; vehicleId: string; force?: boolean }): Promise<Record<string, unknown>> {
  if (!input.force) return {};
  const over = await overridden(id, input);
  return over.length ? { forced: true, overridden: over } : {};
}

/** The drivers and vehicles busy at this ride's time, with the rides they are on (for the assign dialog, which does not offer them). */
export async function rideConflicts(id: string): Promise<{ drivers: string[]; vehicles: string[]; busy: RideBusy }> {
  const busy = (await rideBusy([id]))[id] ?? { drivers: {}, vehicles: {} };
  return { drivers: Object.keys(busy.drivers), vehicles: Object.keys(busy.vehicles), busy };
}

/** What an admin who forced an assignment overrode, for the log: the other rides the chosen driver and vehicle were on. */
async function overridden(id: string, pick: { driverId: string; vehicleId: string }): Promise<Record<string, unknown>[]> {
  const b = (await rideBusy([id]))[id];
  if (!b) return [];
  const one = (what: string) => (s: BusySpan) => ({ what, rider: s.who, from: s.start, to: s.end, ride: s.rideId });
  return [...(b.drivers[pick.driverId] ?? []).map(one("driver")), ...(b.vehicles[pick.vehicleId] ?? []).map(one("vehicle"))];
}

/**
 * Gives a pending ride a driver and a vehicle, in ONE statement that also requires the driver to be available and the vehicle active at
 * that moment and free (no assigned or running ride within 2 hours of this one), the vehicle to have a seat for every passenger and be free
 * too, and makes the ride's OTP (expiring 2 hours after the scheduled time, never sooner than 2 hours from now). Two admins
 * assigning the same ride at once: one succeeds, the other is told it was already assigned.
 */
export async function assignRide(id: string, input: { driverId: string; vehicleId: string; force?: boolean }, actor: Actor): Promise<void> {
  const [row] = rows<Record<string, unknown>>(await db.execute(sql`
    with ${RIDE_SPAN(id)},
    d as (select id, name, email from cab_drivers where id = ${input.driverId} and is_available and ${freeOf(input.force, "driver_id", input.driverId)}),
    v as (select id, number_plate, model from cab_vehicles where id = ${input.vehicleId} and is_active and capacity >= (select passengers from cab_rides where id = ${id})
      and ${freeOf(input.force, "vehicle_id", input.vehicleId)}),
    r as (
      update cab_rides set status = 'assigned', driver_id = (select id from d), vehicle_id = (select id from v),
        driver_name = (select name from d), vehicle_plate = (select number_plate from v), assigned_at = now(), updated_at = now()
      where id = ${id} and status = 'pending' and exists (select 1 from d) and exists (select 1 from v)
      returning id, requested_by_id, requested_by_email, requested_by_name, pickup, dropoff, scheduled_for, passengers),
    otp as (
      insert into cab_ride_otps (ride_id, otp, expires_at)
      select id, ${newOtp()}, greatest(scheduled_for + interval '2 hours', now() + interval '2 hours') from r
      on conflict (ride_id) do update set otp = excluded.otp, attempts = 0, verified_at = null, expires_at = excluded.expires_at, created_at = now())
    select r.*, d.name as driver_name, d.email as driver_email, v.number_plate, v.model from r, d, v`));
  if (!row) {
    const [state] = rows<{ status: string | null; driver: boolean | null; available: boolean | null; vehicle: boolean | null; active: boolean | null; seats: number | null; passengers: number | null;
      driver_busy: boolean | null; vehicle_busy: boolean | null }>(await db.execute(sql`
      with ${RIDE_SPAN(id)}
      select (select status::text from cab_rides where id = ${id}) as status, (select passengers from cab_rides where id = ${id}) as passengers,
        ${busyFor("driver_id", sql`${input.driverId}::uuid`)} as driver_busy, ${busyFor("vehicle_id", sql`${input.vehicleId}::uuid`)} as vehicle_busy,
        (select capacity from cab_vehicles where id = ${input.vehicleId}) as seats,
        exists (select 1 from cab_drivers where id = ${input.driverId}) as driver, (select is_available from cab_drivers where id = ${input.driverId}) as available,
        exists (select 1 from cab_vehicles where id = ${input.vehicleId}) as vehicle, (select is_active from cab_vehicles where id = ${input.vehicleId}) as active`));
    if (!state.status) throw new CabsError("That ride no longer exists. Reload and try again.", 404);
    if (state.status !== "pending") return whyNot(id, "assign");
    if (!state.driver) throw new CabsError("That driver no longer exists. Reload and try again.", 404);
    if (!state.available) throw new CabsError("Driver not available. Choose another driver.", 409);
    if (state.driver_busy && !input.force) throw new CabsError("Driver already has a ride at this time", 409);
    if (!state.vehicle) throw new CabsError("That vehicle no longer exists. Reload and try again.", 404);
    if (!state.active) throw new CabsError("Vehicle inactive. Choose an active vehicle.", 409);
    if (state.vehicle_busy && !input.force) throw new CabsError("Vehicle already assigned at this time", 409);
    throw new CabsError(`That vehicle has ${state.seats} seats and this ride is for ${state.passengers} people. Choose a bigger one.`, 409);
  }
  const ride = { id, pickup: String(row.pickup), dropoff: String(row.dropoff), scheduledFor: new Date(row.scheduled_for as string) };
  await writeCabAudit(actor, "ride_assigned", { rideId: id, subject: subject(ride), details: { driver: row.driver_name, vehicle: row.number_plate, ...(await forcedDetails(id, input)) } });
  await rideAssigned(ride, { userId: String(row.requested_by_id), email: String(row.requested_by_email), name: String(row.requested_by_name) },
    { ...(await driverPerson((row.driver_email as string | null) ?? null)), name: String(row.driver_name) }, { plate: String(row.number_plate), model: String(row.model) },
    Number(row.passengers ?? 1));
}

/**
 * Changes the driver and/or vehicle of an assigned ride (not yet picked up), in ONE statement, with the same checks as assigning: a NEW
 * driver must be available, and the driver and vehicle must be free within 2 hours of this ride (this ride itself does not count), the
 * vehicle active with a seat for every passenger. Keeping the same driver skips the availability check (they already have the ride). The
 * rider's OTP stays the same. Told: the rider (new driver or car), the old driver (taken off) and the new driver (a new ride).
 */
export async function reassignRide(id: string, input: { driverId: string; vehicleId: string; force?: boolean }, actor: Actor): Promise<void> {
  const [row] = rows<Record<string, unknown>>(await db.execute(sql`
    with ${RIDE_SPAN(id)},
    old as (select driver_id, driver_name, vehicle_id, vehicle_plate from cab_rides where id = ${id}),
    d as (select id, name, email from cab_drivers where id = ${input.driverId}
      and (is_available or id = (select driver_id from old)) and ${freeOf(input.force, "driver_id", input.driverId)}),
    v as (select id, number_plate, model from cab_vehicles where id = ${input.vehicleId} and is_active and capacity >= (select passengers from cab_rides where id = ${id})
      and ${freeOf(input.force, "vehicle_id", input.vehicleId)}),
    r as (
      update cab_rides set driver_id = (select id from d), vehicle_id = (select id from v),
        driver_name = (select name from d), vehicle_plate = (select number_plate from v), updated_at = now()
      where id = ${id} and status = 'assigned' and exists (select 1 from d) and exists (select 1 from v)
        and (driver_id is distinct from ${input.driverId}::uuid or vehicle_id is distinct from ${input.vehicleId}::uuid)
      returning id, requested_by_id, requested_by_email, requested_by_name, pickup, dropoff, scheduled_for, passengers)
    select r.*, d.name as driver_name, d.email as driver_email, v.number_plate, v.model,
      old.driver_id as old_driver_id, old.driver_name as old_driver_name, old.vehicle_plate as old_plate,
      (select email from cab_drivers where id = old.driver_id) as old_driver_email
    from r, d, v, old`));
  if (!row) {
    const [state] = rows<{ status: string | null; same: boolean | null; driver: boolean | null; available: boolean | null; current: boolean | null; vehicle: boolean | null;
      active: boolean | null; seats: number | null; passengers: number | null; driver_busy: boolean | null; vehicle_busy: boolean | null }>(await db.execute(sql`
      with ${RIDE_SPAN(id)}
      select (select status::text from cab_rides where id = ${id}) as status, (select passengers from cab_rides where id = ${id}) as passengers,
        (select driver_id = ${input.driverId}::uuid and vehicle_id = ${input.vehicleId}::uuid from cab_rides where id = ${id}) as same,
        (select driver_id = ${input.driverId}::uuid from cab_rides where id = ${id}) as current,
        ${busyFor("driver_id", sql`${input.driverId}::uuid`)} as driver_busy, ${busyFor("vehicle_id", sql`${input.vehicleId}::uuid`)} as vehicle_busy,
        (select capacity from cab_vehicles where id = ${input.vehicleId}) as seats,
        exists (select 1 from cab_drivers where id = ${input.driverId}) as driver, (select is_available from cab_drivers where id = ${input.driverId}) as available,
        exists (select 1 from cab_vehicles where id = ${input.vehicleId}) as vehicle, (select is_active from cab_vehicles where id = ${input.vehicleId}) as active`));
    if (!state.status) throw new CabsError("That ride no longer exists. Reload and try again.", 404);
    if (state.status !== "assigned") {
      throw new CabsError(state.status === "pending" ? "This ride has no driver yet: use Assign." : `This ride is ${state.status.replace("_", " ")}, so it can't be reassigned now.`, 409);
    }
    if (state.same) throw new CabsError("That is the driver and vehicle the ride already has. Choose another driver or vehicle.", 409);
    if (!state.driver) throw new CabsError("That driver no longer exists. Reload and try again.", 404);
    if (!state.available && !state.current) throw new CabsError("Driver not available. Choose another driver.", 409);
    if (state.driver_busy && !input.force) throw new CabsError("Driver already has a ride at this time", 409);
    if (!state.vehicle) throw new CabsError("That vehicle no longer exists. Reload and try again.", 404);
    if (!state.active) throw new CabsError("Vehicle inactive. Choose an active vehicle.", 409);
    if (state.vehicle_busy && !input.force) throw new CabsError("Vehicle already assigned at this time", 409);
    throw new CabsError(`That vehicle has ${state.seats} seats and this ride is for ${state.passengers} people. Choose a bigger one.`, 409);
  }
  const ride = { id, pickup: String(row.pickup), dropoff: String(row.dropoff), scheduledFor: new Date(row.scheduled_for as string) };
  const driverChanged = String(row.old_driver_id) !== input.driverId;
  await writeCabAudit(actor, "ride_reassigned", {
    rideId: id, subject: subject(ride),
    details: { driver: { from: row.old_driver_name, to: row.driver_name }, vehicle: { from: row.old_plate, to: row.number_plate }, ...(await forcedDetails(id, input)) },
  });
  const newDriver = { ...(await driverPerson((row.driver_email as string | null) ?? null)), name: String(row.driver_name) };
  const oldDriver = driverChanged ? await driverPerson((row.old_driver_email as string | null) ?? null) : null;
  await rideReassigned(ride, { userId: String(row.requested_by_id), email: String(row.requested_by_email), name: String(row.requested_by_name) },
    { driverChanged, newDriver, oldDriver, vehicle: { plate: String(row.number_plate), model: String(row.model) }, passengers: Number(row.passengers ?? 1) });
}

/** The assigned driver sets off, for a ride with no OTP (assigned before OTPs existed). Only their own ride, only from assigned. */
export async function startRide(id: string, driver: Pick<CabUser, "id" | "name" | "driverId">): Promise<void> {
  if (!driver.driverId) throw new CabsError("Not allowed.", 403);
  const [row] = rows<{ pickup: string; dropoff: string }>(await db.execute(sql`
    update cab_rides set status = 'in_progress', started_at = now(), updated_at = now()
    where id = ${id} and status = 'assigned' and driver_id = ${driver.driverId} and not exists (select 1 from cab_ride_otps where ride_id = ${id})
    returning pickup, dropoff`));
  if (!row) {
    const ride = await getRide(id);
    if (ride && ride.driverId === driver.driverId && ride.status === "assigned" && ride.hasOtp) throw new CabsError("This ride starts with the rider's OTP.", 409);
    return whyNot(id, "start", { driverId: driver.driverId });
  }
  await writeCabAudit(driver, "ride_started", { rideId: id, subject: subject(row) });
}

/** The assigned driver has dropped the person off. Only their own ride, only from in_progress. */
export async function completeRide(id: string, driver: Pick<CabUser, "id" | "name" | "driverId">): Promise<void> {
  if (!driver.driverId) throw new CabsError("Not allowed.", 403);
  const [row] = rows<Record<string, unknown>>(await db.execute(sql`
    update cab_rides set status = 'completed', completed_at = now(), updated_at = now()
    where id = ${id} and status = 'in_progress' and driver_id = ${driver.driverId}
    returning pickup, dropoff, scheduled_for, requested_by_id, requested_by_email`));
  if (!row) return whyNot(id, "complete", { driverId: driver.driverId });
  const ride = { id, pickup: String(row.pickup), dropoff: String(row.dropoff), scheduledFor: new Date(row.scheduled_for as string) };
  await writeCabAudit(driver, "ride_completed", { rideId: id, subject: subject(ride) });
  await rideCompleted(ride, { userId: String(row.requested_by_id), email: String(row.requested_by_email) });
}

/**
 * Cancels a ride. The person who booked it may cancel it while it is pending (no reason needed). An admin may cancel any pending or
 * assigned ride, with a reason, which the person (and the driver, if one was assigned) is told.
 */
export async function cancelRide(id: string, actor: Actor, opts: { asAdmin: boolean; reason: string | null }): Promise<void> {
  if (opts.asAdmin && !opts.reason) throw new CabsError("Give a reason for cancelling.");
  const who = opts.asAdmin ? sql`status in ('pending', 'assigned')` : sql`status = 'pending' and requested_by_id = ${actor.id}`;
  const [row] = rows<Record<string, unknown>>(await db.execute(sql`
    with r as (
      update cab_rides set status = 'cancelled', cancelled_at = now(), cancelled_by_name = ${actor.name}, cancel_reason = ${opts.reason}, updated_at = now()
      where id = ${id} and ${who}
      returning pickup, dropoff, scheduled_for, requested_by_id, requested_by_email, driver_id)
    select r.*, d.id as had_driver, d.email as driver_email from r left join cab_drivers d on d.id = r.driver_id`));
  if (!row) {
    const ride = await getRide(id);
    if (!ride || (!opts.asAdmin && ride.requestedById !== actor.id)) throw new CabsError("That ride no longer exists. Reload and try again.", 404);
    if (!opts.asAdmin && ride.status !== "cancelled") throw new CabsError(`This ride is ${ride.status.replace("_", " ")}: only a pending ride can be cancelled here. Ask a Cabs admin.`, 409);
    return whyNot(id, "cancel");
  }
  const ride = { id, pickup: String(row.pickup), dropoff: String(row.dropoff), scheduledFor: new Date(row.scheduled_for as string) };
  await writeCabAudit(actor, "ride_cancelled", { rideId: id, subject: subject(ride), details: { reason: opts.reason, byAdmin: opts.asAdmin } });
  if (opts.asAdmin) {
    const driver = row.had_driver ? await driverPerson((row.driver_email as string | null) ?? null) : null;
    await rideCancelledByAdmin(ride, { userId: String(row.requested_by_id), email: String(row.requested_by_email) }, opts.reason!, driver);
  }
}

/** The admin dashboard's figures: rides waiting, today's rides (India time), running now, and the fleet. */
export async function adminStats(): Promise<{ pending: number; today: number; inProgress: number; completedToday: number; vehicles: number; drivers: number; available: number }> {
  const [x] = rows<Record<string, number>>(await db.execute(sql`
    select (select count(*) from cab_rides where status = 'pending')::int as pending,
      (select count(*) from cab_rides where status = 'completed'
        and (completed_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date)::int as completed_today,
      (select count(*) from cab_rides where status <> 'cancelled'
        and (scheduled_for at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date)::int as today,
      (select count(*) from cab_rides where status = 'in_progress')::int as in_progress,
      (select count(*) from cab_vehicles where is_active)::int as vehicles,
      (select count(*) from cab_drivers)::int as drivers,
      (select count(*) from cab_drivers where is_available)::int as available`));
  return { pending: x.pending, today: x.today, inProgress: x.in_progress, completedToday: x.completed_today, vehicles: x.vehicles, drivers: x.drivers, available: x.available };
}

/**
 * The Cabs Admin sidebar's badges, in one query: rides in progress (Live Trips), rides waiting for a driver (Pending Requests), and drivers
 * who asked for a login OTP in the last 24 hours and have not been given one yet (Drivers).
 */
export async function adminBadges(): Promise<{ live: number; pending: number; loginRequests: number }> {
  const [x] = rows<{ live: number; pending: number; login: number }>(await db.execute(sql`
    select count(*) filter (where status = 'in_progress')::int as live, count(*) filter (where status = 'pending')::int as pending,
      (select count(*) from cab_drivers where login_requested_at > now() - interval '24 hours')::int as login
    from cab_rides where status in ('in_progress', 'pending')`));
  return { live: x?.live ?? 0, pending: x?.pending ?? 0, loginRequests: x?.login ?? 0 };
}

/** How many rides this person has booked this month (India time), for their Account page. */
export async function ridesThisMonth(userId: string): Promise<number> {
  return rows<{ n: number }>(await db.execute(sql`
    select count(*)::int as n from cab_rides where requested_by_id = ${userId}
      and date_trunc('month', created_at at time zone 'Asia/Kolkata') = date_trunc('month', now() at time zone 'Asia/Kolkata')`))[0].n;
}

/** Ids and statuses of this person's rides from the last 30 days, for the alerts a rider's open page shows when one changes. */
export async function myRideStatuses(userId: string): Promise<{ id: string; status: RideStatus; pickup: string; dropoff: string; driverName: string | null; vehiclePlate: string | null }[]> {
  return rows<Record<string, unknown>>(await db.execute(sql`
    select id, status::text as status, pickup, dropoff, driver_name, vehicle_plate from cab_rides
    where requested_by_id = ${userId} and created_at > now() - interval '30 days' order by created_at desc limit 50`)).map((x) => ({
    id: String(x.id), status: x.status as RideStatus, pickup: String(x.pickup), dropoff: String(x.dropoff), driverName: (x.driver_name as string) ?? null, vehiclePlate: (x.vehicle_plate as string) ?? null,
  }));
}

/** A driver's rides still to do (assigned or under way): what the driver app checks every 30 seconds for new ones. */
export async function driverOpenRides(driverId: string): Promise<{ id: string; status: RideStatus; pickup: string; dropoff: string; scheduledFor: string }[]> {
  return rows<Record<string, unknown>>(await db.execute(sql`
    select id, status::text as status, pickup, dropoff, scheduled_for from cab_rides
    where driver_id = ${driverId} and status in ('assigned', 'in_progress') order by scheduled_for asc limit 100`)).map((x) => ({
    id: String(x.id), status: x.status as RideStatus, pickup: String(x.pickup), dropoff: String(x.dropoff), scheduledFor: new Date(x.scheduled_for as string).toISOString(),
  }));
}

/** Available drivers, for assigning a ride (with their usual vehicle, offered first). */
export async function availableDrivers(): Promise<{ id: string; name: string }[]> {
  return rows<{ id: string; name: string }>(await db.execute(sql`select id, name from cab_drivers where is_available order by name`));
}
