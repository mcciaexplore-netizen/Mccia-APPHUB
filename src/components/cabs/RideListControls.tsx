import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { listHref, type SortDir } from "@/lib/cabs/ride-order";

/**
 * The sort toggle above Cabs Admin's ride tables: "↓ Oldest First" (the default: dates from the soonest at the top; past rides last) and "↑ Newest First"
 * (the dates turned round inside each group). A link, so it works without scripts, keeps every filter, and the choice is in the address (sort=desc).
 */
export function SortToggle({ path, values, sort }: { path: string; values: Record<string, string | undefined>; sort: SortDir }) {
  const asc = sort === "asc";
  const label = asc ? "Oldest First" : "Newest First";
  const hint = asc ? "Soonest at the top; past rides last, most recent first. Press to turn the dates round." : "Furthest ahead at the top; past rides last, oldest first. Press to go back.";
  return (
    <Link href={listHref(path, { ...values, sort: asc ? "desc" : undefined })} className="btn btn-ghost btn-sm" data-sort-toggle={sort} title={hint} aria-label={`${label}. ${hint}`}>
      {asc ? <ArrowDown size={14} aria-hidden /> : <ArrowUp size={14} aria-hidden />} {label}
    </Link>
  );
}

/** From / To / Filter / Clear above the table (Upcoming Rides). The days are in the address, so they stay while the page is refreshed or acted on. */
export function RideDateFilter({ path, from, to, sort }: { path: string; from: string; to: string; sort: SortDir }) {
  return (
    <form className="flex flex-wrap items-end gap-3" method="get" action={path} data-date-filter>
      <label className="block"><span className="label-xs mb-1.5 block">From</span><input type="date" name="from" className="input !w-auto" defaultValue={from} max={to || undefined} /></label>
      <label className="block"><span className="label-xs mb-1.5 block">To</span><input type="date" name="to" className="input !w-auto" defaultValue={to} min={from || undefined} /></label>
      {sort === "desc" && <input type="hidden" name="sort" value="desc" />}
      <button className="btn btn-primary btn-sm">Filter</button>
      <Link href={listHref(path, { sort: sort === "desc" ? "desc" : undefined })} className="btn btn-ghost btn-sm" data-clear-filter>Clear</Link>
      <div className="ml-auto"><SortToggle path={path} values={{ from, to }} sort={sort} /></div>
    </form>
  );
}
