"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { EMPLOYMENT_STATUSES, EMPLOYMENT_TYPES, STATUS_LABEL, TYPE_LABEL } from "@/lib/hr/fields";
import { StatusBadge } from "./ui";

export type ListRow = {
  id: string; name: string; email: string; avatarUrl: string | null; code: string | null; department: string | null; designation: string | null;
  type: string; status: string; joiningDate: string | null; badge: "Active" | "Inactive" | "Intern" | "Consultant";
};

const day = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

/** Everyone in the hub, searchable and filterable; a row opens the person's HR profile. */
export function EmployeeList({ rows }: { rows: ListRow[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const departments = useMemo(() => [...new Set(rows.map((r) => r.department).filter((d): d is string => !!d))].sort(), [rows]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) =>
      (!t || `${r.name} ${r.email} ${r.code ?? ""} ${r.designation ?? ""}`.toLowerCase().includes(t)) &&
      (!dept || (dept === "-" ? !r.department : r.department === dept)) &&
      (!type || r.type === type) &&
      (!status || r.status === status));
  }, [rows, q, dept, type, status]);

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_10rem_10rem]">
        <label className="relative">
          <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
          <input className="input !pl-9" aria-label="Search" placeholder="Search name, email, employee ID, designation" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select className="input" aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">All departments</option>
          {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          <option value="-">No department</option>
        </select>
        <select className="input" aria-label="Employment type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {EMPLOYMENT_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select className="input" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {EMPLOYMENT_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <p className="text-xs text-subtle">{shown.length} of {rows.length} people</p>
      <div className="overflow-x-auto rounded-[12px] border border-line bg-white">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-wider text-subtle">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-3 py-3 font-semibold">Employee ID</th>
              <th className="px-3 py-3 font-semibold">Department</th>
              <th className="px-3 py-3 font-semibold">Designation</th>
              <th className="px-3 py-3 font-semibold">Type</th>
              <th className="px-3 py-3 font-semibold">Status</th>
              <th className="px-3 py-3 font-semibold">Joined</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="cursor-pointer border-b border-line last:border-0 hover:bg-alt" onClick={() => router.push(`/hr-admin/employees/${r.id}`)}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <Avatar name={r.name} src={r.avatarUrl} size={34} />
                    <div className="min-w-0">
                      <Link href={`/hr-admin/employees/${r.id}`} className="block truncate font-semibold text-ink hover:text-primary" onClick={(e) => e.stopPropagation()}>{r.name}</Link>
                      <span className="block truncate text-xs text-subtle">{r.email}</span>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-ink">{r.code ?? "—"}</td>
                <td className="px-3 py-2.5 text-ink">{r.department ?? "—"}</td>
                <td className="px-3 py-2.5 text-ink">{r.designation ?? "—"}</td>
                <td className="px-3 py-2.5 text-ink">{TYPE_LABEL[r.type] ?? r.type}</td>
                <td className="px-3 py-2.5"><StatusBadge badge={r.badge} title={STATUS_LABEL[r.status]} /></td>
                <td className="whitespace-nowrap px-3 py-2.5 text-ink">{day(r.joiningDate)}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-subtle">Nobody matches.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
