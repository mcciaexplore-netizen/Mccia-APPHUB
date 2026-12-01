import Link from "next/link";
import { AdminRidesView } from "@/components/cabs/AdminRidesView";
import { rideView } from "@/components/cabs/RideCard";
import { SortToggle } from "@/components/cabs/RideListControls";
import { availableDrivers, listRides, rideBusy } from "@/lib/cabs/bookings";
import { RIDE_STATUSES, RIDE_STATUS_LABEL, type RideStatus } from "@/lib/cabs/cabs.manifest";
import { listDrivers } from "@/lib/cabs/drivers";
import { requireAdminPage } from "@/lib/cabs/guard";
import { listBranchNames } from "@/lib/cabs/host-adapter";
import { dayParam, firstParam, isExpired, listHref, orderRides, parseSort } from "@/lib/cabs/ride-order";
import { serverNow } from "@/lib/cabs/validation";
import { activeVehicles } from "@/lib/cabs/vehicles";

export const metadata = { title: "All Trips · Cabs Admin · MCCIA App Hub" };

const PATH = "/cabs/admin/trips";

/**
 * All Trips: every ride, filtered by status, scheduled day (From / To), driver and branch: assign the pending ones, cancel with a reason. The filters
 * are in the address, so they stay while the page is refreshed or acted on. Active rides come first, soonest at the top, then finished ones, then
 * expired ones (pending or assigned, pickup time passed: grey), the most recent of each first; the toggle turns the dates round (lib/cabs/ride-order.ts).
 */
export default async function AdminRidesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const f = { status: firstParam(sp.status), from: dayParam(firstParam(sp.from)), to: dayParam(firstParam(sp.to)), driver: firstParam(sp.driver), branch: firstParam(sp.branch), user: firstParam(sp.user) };
  const sort = parseSort(firstParam(sp.sort));
  const userId = /^[0-9a-f-]{36}$/i.test(f.user) ? f.user : undefined;
  const status = (RIDE_STATUSES as string[]).includes(f.status) ? (f.status as RideStatus) : undefined;
  const now = serverNow();
  const [found, drivers, allDrivers, vehicles, branches] = await Promise.all([
    listRides({ status, from: f.from, to: f.to, driverId: /^[0-9a-f-]{36}$/i.test(f.driver) ? f.driver : undefined, branch: f.branch || undefined, requestedById: userId }, 500),
    availableDrivers(), listDrivers(), activeVehicles(), listBranchNames(),
  ]);
  const rides = orderRides(found, now, sort);
  const busy = await rideBusy(rides.filter((r) => (r.status === "pending" || r.status === "assigned") && !isExpired(r, now)).map((r) => r.id));
  const expired = rides.filter((r) => isExpired(r, now)).length;
  const filtered = Object.values(f).some(Boolean);
  return (
    <div className="page-enter space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl">All Trips</h1>
          <p className="text-sm text-muted">
            {rides.length} {rides.length === 1 ? "trip" : "trips"}{filtered ? " match" : ""}{userId && rides[0] ? ` booked by ${rides[0].requestedByName}` : ""}: rides still to come first ({sort === "asc" ? "soonest" : "furthest ahead"} at the top), then finished ones, then expired ones.
            {expired > 0 && ` ${expired} ${expired === 1 ? "is" : "are"} past ${expired === 1 ? "its" : "their"} pickup time (grey, at the bottom).`}
          </p>
        </div>
        <Link href="/cabs/admin/activity" className="text-sm font-semibold text-primary" data-user-activity-link>User Activity →</Link>
      </div>
      <form className="flex flex-wrap items-end gap-3" method="get" action={PATH} data-date-filter>
        <label className="block"><span className="label-xs mb-1.5 block">Status</span>
          <select name="status" className="input !w-auto" defaultValue={f.status}><option value="">All</option>{RIDE_STATUSES.map((s) => <option key={s} value={s}>{RIDE_STATUS_LABEL[s]}</option>)}</select></label>
        <label className="block"><span className="label-xs mb-1.5 block">From</span><input type="date" name="from" className="input !w-auto" defaultValue={f.from} max={f.to || undefined} /></label>
        <label className="block"><span className="label-xs mb-1.5 block">To</span><input type="date" name="to" className="input !w-auto" defaultValue={f.to} min={f.from || undefined} /></label>
        <label className="block"><span className="label-xs mb-1.5 block">Driver</span>
          <select name="driver" className="input !w-auto" defaultValue={f.driver}><option value="">Any</option>{allDrivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="block"><span className="label-xs mb-1.5 block">Branch</span>
          <select name="branch" className="input !w-auto" defaultValue={f.branch}><option value="">Any</option>{branches.map((b) => <option key={b} value={b}>{b}</option>)}</select></label>
        {userId && <input type="hidden" name="user" value={userId} />}
        {sort === "desc" && <input type="hidden" name="sort" value="desc" />}
        <button className="btn btn-primary btn-sm">Filter</button>
        <Link href={listHref(PATH, { sort: sort === "desc" ? "desc" : undefined })} className="btn btn-ghost btn-sm" data-clear-filter>Clear</Link>
        <div className="ml-auto"><SortToggle path={PATH} values={{ status: f.status, from: f.from, to: f.to, driver: f.driver, branch: f.branch, user: userId }} sort={sort} /></div>
      </form>
      {f.from && f.to && f.from > f.to && <p className="text-sm font-semibold text-brand-red" role="alert" data-range-problem>The From day is after the To day, so no trip can match.</p>}
      <AdminRidesView variant="trips" now={now} busy={busy} rides={rides.map((r) => ({ ...rideView(r), expired: isExpired(r, now) }))} drivers={drivers} vehicles={vehicles} empty={filtered ? "No trips match." : "No trips yet."} />
    </div>
  );
}
