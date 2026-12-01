import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SectionCard, type Lookups } from "@/components/hr/forms";
import { RowsTable } from "@/components/hr/RowsTable";
import { DocSlots, DocumentStore } from "@/components/hr/Documents";
import { AdminNote } from "@/components/hr/bits";
import { Badge, Bars, Card, Stat, dayTone, fmtDay, fmtMoment, type Tone } from "@/components/hr/ui";
import { DOC_SLOTS, SELF_EMPLOYMENT_VIEW, SELF_PERSONAL_EDIT, rupees, type SectionKey } from "@/lib/hr/fields";
import { hrCryptoConfigured, HrCryptoError } from "@/lib/hr/crypto";
import type { HrViewer } from "@/lib/hr/dal";
import { listDocuments, listRows, readSection } from "@/lib/hr/profile";
import { adminOverview, attendanceMonth, leaveOverview, reportData } from "@/lib/hr/insights";
import { eachDay, formatMonth, istDay, monthRange, shiftMonth, weekday } from "@/lib/attendance/time";

/** The body of each profile tab (server side). Edits happen in the client pieces, through /api/hr-admin/employees/<id>/<section>. */

/** `self`: the person on their own profile; `edit`: open the Personal form at once ("Fill now"). */
type Ctx = { id: string; viewer: HrViewer; self: boolean; l: Lookups; month: string; year: number; edit: boolean };

const href = (id: string, tab: string, extra: Record<string, string> = {}) => `/hr-admin/employees/${id}?${new URLSearchParams({ tab, ...extra }).toString()}`;

function Notice({ tone = "amber", children }: { tone?: "amber" | "red"; children: React.ReactNode }) {
  return <p className={`alert ${tone === "red" ? "alert-red" : ""} text-sm`}>{children}</p>;
}

/** A section kept as fields, with the tab's upload slots under it. */
export async function SectionTab({ c, section }: { c: Ctx; section: SectionKey }) {
  if ((section === "identity" || section === "bank") && !hrCryptoConfigured()) {
    return <Notice>Identity and bank details are stored encrypted, and the encryption key is not set up yet: the Support Admin must add <code>HR_DATA_KEY</code> on the server (Vercel) before anything can be saved or shown here.</Notice>;
  }
  let values;
  try {
    values = await readSection(c.id, section);
  } catch (e) {
    if (e instanceof HrCryptoError) return <Notice tone="red">{e.message}</Notice>;
    throw e;
  }
  const slots = DOC_SLOTS[section];
  const docs = slots ? await listDocuments(c.id, { tab: section, hidePrivate: c.self }) : [];
  return (
    <div className="space-y-5">
      <SectionCard
        employeeId={c.id} section={section} values={values} l={c.l} canReveal={c.viewer.canReveal}
        // A person fills in their own Personal details (only their own fields); everything else is HR's.
        canEdit={c.viewer.canEdit || (c.self && section === "personal")}
        editKeys={c.self ? SELF_PERSONAL_EDIT : undefined}
        viewKeys={c.self && section === "employment" ? SELF_EMPLOYMENT_VIEW : undefined}
        startEditing={c.edit && section === "personal"}
      >
        {slots && <DocSlots employeeId={c.id} slots={slots} docs={docs} canEdit={c.viewer.canEdit} />}
      </SectionCard>
      {section === "identity" && c.viewer.canViewAll && !c.viewer.canReveal && <p className="text-xs text-subtle">Numbers are masked. Only the HR Admin can see them in full.</p>}
    </div>
  );
}

export async function SalaryTab({ c }: { c: Ctx }) {
  const [values, history, docs] = await Promise.all([readSection(c.id, "salary"), listRows(c.id, "salary_history"), listDocuments(c.id, { tab: "salary" })]);
  const props = { employeeId: c.id, section: "salary", kind: "salary_history" as const, canEdit: c.viewer.canEdit, l: c.l };
  return (
    <div className="space-y-5">
      <SectionCard employeeId={c.id} section="salary" values={values} l={c.l} canEdit={c.viewer.canEdit} canReveal={false} />
      <RowsTable {...props} title="Salary revision history" preset={{ kind: "revision" }} rows={history.filter((r) => r.values.kind === "revision")} />
      <RowsTable {...props} title="Increment history" preset={{ kind: "increment" }} rows={history.filter((r) => r.values.kind === "increment")} />
      <Card title="Payslips"><DocSlots employeeId={c.id} slots={DOC_SLOTS.salary} docs={docs} canEdit={c.viewer.canEdit} /></Card>
    </div>
  );
}

export async function PerformanceTab({ c }: { c: Ctx }) {
  const [values, reviews, appraisals, promotions] = await Promise.all([readSection(c.id, "performance"), listRows(c.id, "review"), listRows(c.id, "appraisal"), listRows(c.id, "promotion")]);
  const p = { employeeId: c.id, section: "performance", canEdit: c.viewer.canEdit, l: c.l };
  return (
    <div className="space-y-5">
      <RowsTable {...p} kind="review" rows={reviews} />
      <SectionCard employeeId={c.id} section="performance" values={values} l={c.l} canEdit={c.viewer.canEdit} canReveal={false} title="Goals, feedback and rating" />
      <RowsTable {...p} kind="appraisal" rows={appraisals} />
      <RowsTable {...p} kind="promotion" rows={promotions} />
    </div>
  );
}

export async function ListTab({ c, kind }: { c: Ctx; kind: "asset" | "training" }) {
  const rows = await listRows(c.id, kind);
  const allocated = kind === "asset" ? rows.filter((r) => r.values.status === "allocated").length : 0;
  return (
    <div className="space-y-4">
      {kind === "asset" && <p className="text-sm text-muted">{allocated ? `${allocated} asset${allocated === 1 ? "" : "s"} with the person now.` : "No assets with the person now."}</p>}
      <RowsTable employeeId={c.id} section={kind === "asset" ? "assets" : "training"} kind={kind} rows={rows} canEdit={c.viewer.canEdit} l={c.l} quickReturn={kind === "asset"} />
    </div>
  );
}

export async function DocumentsTab({ c }: { c: Ctx }) {
  const docs = await listDocuments(c.id, { hidePrivate: c.self });
  return <DocumentStore employeeId={c.id} docs={docs} canEdit={c.viewer.canEdit} />;
}

function MonthNav({ id, tab, month }: { id: string; tab: string; month: string }) {
  const now = istDay().slice(0, 7);
  return (
    <div className="flex items-center gap-1">
      <Link aria-label="Previous month" className="btn btn-ghost btn-sm" href={href(id, tab, { month: shiftMonth(month, -1) })}><ChevronLeft size={14} /></Link>
      <span className="min-w-28 text-center text-sm font-semibold text-ink">{formatMonth(month)}</span>
      {month < now ? <Link aria-label="Next month" className="btn btn-ghost btn-sm" href={href(id, tab, { month: shiftMonth(month, 1) })}><ChevronRight size={14} /></Link> : <span className="w-[2.4rem]" />}
    </div>
  );
}

/** A Monday-first month grid; `cell` draws each day. */
function MonthGrid({ month, today, cell }: { month: string; today: string; cell: (day: string) => React.ReactNode }) {
  const { from, to } = monthRange(month);
  const days = eachDay(from, to);
  const lead = (weekday(from) + 6) % 7;
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[40rem] grid-cols-7 gap-1.5">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="text-center text-[0.68rem] font-bold uppercase tracking-wider text-subtle">{d}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`lead-${i}`} />)}
        {days.map((d) => (
          <div key={d} className={`min-h-[5.2rem] rounded-[10px] border p-1.5 text-xs ${d === today ? "border-primary" : "border-line"}`}>
            <span className="font-bold text-ink">{Number(d.slice(8))}</span>
            {cell(d)}
          </div>
        ))}
      </div>
    </div>
  );
}

const REQ_TONE: Record<string, Tone> = { pending: "amber", approved: "green", rejected: "red", cancelled: "neutral" };

export async function AttendanceTab({ c }: { c: Ctx }) {
  const a = await attendanceMonth(c.id, c.month);
  const byDay = new Map(a.days.map((d) => [d.day, d]));
  const s = a.summary;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <Stat label="Working days" value={s.workingDays} />
        <Stat label="Present" value={s.present} />
        <Stat label="Absent" value={s.absent} />
        <Stat label="Late" value={s.late} />
        <Stat label="WFH" value={s.wfh} />
        <Stat label="On leave" value={s.leave} hint={`${s.hours} h worked`} />
      </div>
      <Card title="Calendar" action={<MonthNav id={c.id} tab="attendance" month={c.month} />}>
        <MonthGrid month={c.month} today={a.today} cell={(day) => {
          const v = byDay.get(day);
          if (!v || v.status === "upcoming" || v.status === "untracked") return null;
          return (
            <div className="mt-1 space-y-1">
              {v.status !== "pending" && <Badge tone={dayTone(v.tone)}>{v.label}</Badge>}
              {(v.checkIn || v.checkOut) && <p className="font-mono text-[0.7rem] text-muted">{v.checkIn ?? "—"} – {v.checkOut ?? "—"}</p>}
              <div className="flex flex-wrap gap-1">
                {v.late && <Badge tone="amber">Late</Badge>}
                {v.earlyOut && <Badge tone="amber">Early</Badge>}
                {v.wfh && v.status !== "wfh" && <Badge tone="teal">WFH</Badge>}
              </div>
              {v.note && <p className="truncate text-[0.68rem] text-subtle" title={v.note}>{v.note}</p>}
            </div>
          );
        }} />
      </Card>
      <Card title="Corrections (regularization) history">
        {a.corrections.length === 0 ? <p className="text-sm text-subtle">No corrections asked for.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead><tr className="border-b border-line text-xs uppercase tracking-wider text-subtle"><th className="px-2 py-2">Day</th><th className="px-2 py-2">Kind</th><th className="px-2 py-2">Times asked</th><th className="px-2 py-2">Reason</th><th className="px-2 py-2">Status</th></tr></thead>
              <tbody>
                {a.corrections.map((r) => (
                  <tr key={r.id} className="border-b border-line align-top last:border-0">
                    <td className="whitespace-nowrap px-2 py-2 text-ink">{fmtDay(r.date)}</td>
                    <td className="px-2 py-2 text-ink">{r.isFuture ? "Planned day" : r.missed === "both" ? "Missed both" : r.missed === "checkin" ? "Missed check-in" : "Missed check-out"}</td>
                    <td className="whitespace-nowrap px-2 py-2 font-mono text-xs text-ink">{r.requestedCheckin?.slice(0, 5) ?? "—"} – {r.requestedCheckout?.slice(0, 5) ?? "—"}</td>
                    <td className="px-2 py-2 text-ink">{r.reason}{r.remark && <span className="block text-xs text-subtle">Reply: {r.remark}</span>}</td>
                    <td className="px-2 py-2"><Badge tone={REQ_TONE[r.status] ?? "neutral"}>{r.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export async function LeaveTab({ c }: { c: Ctx }) {
  const { balances, history } = await leaveOverview(c.id, c.year);
  const { from, to } = monthRange(c.month);
  const approved = history.filter((h) => h.status === "approved" && h.startDate <= to && h.endDate >= from);
  const thisYear = Number(istDay().slice(0, 4));
  return (
    <div className="space-y-5">
      <Card
        title={`Leave balance ${c.year}`}
        action={
          <div className="flex items-center gap-1">
            <Link aria-label="Previous year" className="btn btn-ghost btn-sm" href={href(c.id, "leave", { year: String(c.year - 1), month: c.month })}><ChevronLeft size={14} /></Link>
            {c.year < thisYear && <Link aria-label="Next year" className="btn btn-ghost btn-sm" href={href(c.id, "leave", { year: String(c.year + 1), month: c.month })}><ChevronRight size={14} /></Link>}
          </div>
        }
      >
        {balances.length === 0 ? <p className="text-sm text-subtle">No leave types apply to this person.</p> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {balances.map((b) => (
              <div key={b.name} className="rounded-[10px] border border-line p-3">
                <p className="text-sm font-semibold text-ink">{b.name}</p>
                <p className="mt-1 text-2xl font-bold text-ink">{b.balance}<span className="ml-1 text-xs font-normal text-subtle">days left</span></p>
                <p className="text-xs text-subtle">{b.compoff ? "Earned comp-offs not yet used" : `${b.entitled} entitled · ${b.booked} taken · ${b.pending} pending`}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="Leave calendar" action={<MonthNav id={c.id} tab="leave" month={c.month} />}>
        <MonthGrid month={c.month} today={istDay()} cell={(day) => {
          const l = approved.find((h) => h.startDate <= day && h.endDate >= day);
          return l ? <div className="mt-1"><Badge tone="blue">{l.typeName}{l.halfDay !== "none" ? " (½)" : ""}</Badge></div> : null;
        }} />
      </Card>
      <Card title="Leave history">
        {history.length === 0 ? <p className="text-sm text-subtle">No leave asked for yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead><tr className="border-b border-line text-xs uppercase tracking-wider text-subtle"><th className="px-2 py-2">Type</th><th className="px-2 py-2">From</th><th className="px-2 py-2">To</th><th className="px-2 py-2">Days</th><th className="px-2 py-2">Reason</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Applied</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b border-line align-top last:border-0">
                    <td className="px-2 py-2 text-ink">{h.typeName}{h.halfDay !== "none" ? ` (${h.halfDay} half)` : ""}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-ink">{fmtDay(h.startDate)}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-ink">{fmtDay(h.endDate)}</td>
                    <td className="px-2 py-2 text-ink">{h.days}</td>
                    <td className="px-2 py-2 text-ink">{h.reason || "—"}{h.remark && <span className="block text-xs text-subtle">Reply: {h.remark}</span>}</td>
                    <td className="px-2 py-2"><Badge tone={REQ_TONE[h.status] ?? "neutral"}>{h.status === "pending" ? "Applied" : h.status.charAt(0).toUpperCase() + h.status.slice(1)}</Badge></td>
                    <td className="whitespace-nowrap px-2 py-2 text-xs text-subtle">{fmtDay(h.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function ChangeTable({ rows, empty }: { rows: { at: string; by: string; from: string; to: string; field?: string }[]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-subtle">{empty}</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r, i) => (
        <li key={`${r.at}-${i}`} className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xs text-subtle">{fmtMoment(r.at)}</span>
          {r.field && <span className="font-semibold text-ink">{r.field}:</span>}
          <span className="text-muted line-through">{r.from}</span>
          <span className="text-ink">→ {r.to}</span>
          <span className="text-xs text-subtle">by {r.by}</span>
        </li>
      ))}
    </ul>
  );
}

export async function AdminTab({ c }: { c: Ctx }) {
  const a = await adminOverview(c.id);
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Probation & confirmation">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="label-xs">Joined</dt><dd className="text-ink">{fmtDay(a.probation.joiningDate)}</dd></div>
            <div><dt className="label-xs">Probation period</dt><dd className="text-ink">{a.probation.probationPeriod ?? "—"}</dd></div>
            <div><dt className="label-xs">Confirmation date</dt><dd className="text-ink">{fmtDay(a.probation.confirmationDate)}</dd></div>
            <div><dt className="label-xs">State</dt><dd><Badge tone={a.probation.state === "Confirmed" ? "green" : a.probation.state === "Not tracked" ? "neutral" : "amber"}>{a.probation.state}</Badge></dd></div>
          </dl>
        </Card>
        <Card title="Contracts & renewals">
          {a.contracts.length === 0 ? <p className="text-sm text-subtle">No contract dates recorded.</p> : (
            <ul className="space-y-2 text-sm">
              {a.contracts.map((x) => (
                <li key={x.kind}><span className="font-semibold text-ink">{x.kind}</span> <span className="text-muted">{fmtDay(x.start)} – {fmtDay(x.end)}{x.renewal ? ` · renewal ${fmtDay(x.renewal)}` : ""}</span></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Branch transfers"><ChangeTable rows={a.branchTransfers} empty="No branch changes recorded." /></Card>
        <Card title="Department transfers"><ChangeTable rows={a.departmentTransfers} empty="No department changes recorded." /></Card>
      </div>
      <Card title="Status, type and designation changes"><ChangeTable rows={a.statusChanges} empty="No changes recorded." /></Card>
      <Card title="Audit log">
        {c.viewer.canEdit && <div className="mb-4"><AdminNote employeeId={c.id} /></div>}
        {a.trail.length === 0 ? <p className="text-sm text-subtle">Nothing has been changed on this profile yet.</p> : (
          <ul className="divide-y divide-line text-sm">
            {a.trail.map((t) => (
              <li key={t.id} className="py-2.5">
                <p className="text-ink"><span className="font-semibold">{t.summary}</span></p>
                <p className="text-xs text-subtle">{fmtMoment(t.createdAt)} · {t.actorName}</p>
                {Object.keys(t.changes).length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {Object.entries(t.changes).map(([k, v]) => (
                      <li key={k} className="text-muted">{k}{v === true ? " changed" : <>: <span className="line-through">{v.from}</span> → <span className="text-ink">{v.to}</span></>}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export async function ReportsTab({ c }: { c: Ctx }) {
  const r = await reportData(c.id);
  const years = r.tenureDays == null ? null : r.tenureDays / 365.25;
  const maxCtc = Math.max(0, ...r.salaryPoints.map((p) => p.ctc));
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Attendance rate" value={r.attendanceRate == null ? "—" : `${r.attendanceRate}%`} hint="Last 12 months, days present or WFH of days counted" />
        <Stat label="Leave used" value={r.leave.utilisation == null ? "—" : `${r.leave.utilisation}%`} hint={`${r.leave.used} of ${r.leave.entitled} days in ${r.leave.year}`} />
        <Stat label="Latest rating" value={r.ratings.length ? `${r.ratings[r.ratings.length - 1].rating} / 5` : "—"} hint={r.ratings.length ? r.ratings[r.ratings.length - 1].label : "No ratings yet"} />
        <Stat label="Tenure" value={years == null ? "—" : years >= 1 ? `${years.toFixed(1)} yrs` : `${Math.round((r.tenureDays ?? 0) / 30.4)} mo`} hint={years == null ? "Joining date not recorded" : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Attendance rate by month">
          <Bars max={100} format={(n) => `${n}%`} items={r.months.map((m) => ({ label: formatMonth(m.month), value: m.rate, note: `${m.present} of ${m.counted} days` }))} empty="No attendance recorded in the last 12 months." />
        </Card>
        <Card title={`Leave utilisation ${r.leave.year}`}>
          <Bars max={Math.max(1, ...r.leave.lines.map((l) => l.entitled))} format={(n) => `${n} d`} items={r.leave.lines.map((l) => ({ label: l.name, value: l.used, note: `${l.used} of ${l.entitled} days` }))} empty="No leave types apply." />
        </Card>
        <Card title="Performance trend">
          <Bars max={5} format={(n) => `${n} / 5`} items={r.ratings.map((x) => ({ label: x.label || fmtDay(x.date), value: x.rating, note: fmtDay(x.date) }))} empty="No rated reviews or appraisals yet." />
        </Card>
        <Card title="Salary history (annual CTC)">
          <Bars max={maxCtc} format={(n) => rupees(n)} items={r.salaryPoints.map((p) => ({ label: fmtDay(p.date), value: p.ctc, note: p.kind }))} empty="No salary changes recorded." />
        </Card>
      </div>
      <Card title="Tenure timeline">
        {r.timeline.length === 0 ? <p className="text-sm text-subtle">Record the joining date (Employment tab) to start the timeline.</p> : (
          <ol className="relative ml-2 space-y-3 border-l-2 border-line pl-5">
            {r.timeline.map((t, i) => (
              <li key={`${t.date}-${i}`} className="relative">
                <span className="absolute -left-[1.68rem] top-1 h-3 w-3 rounded-full border-2 border-white bg-primary" />
                <p className="text-xs text-subtle">{fmtDay(t.date)}</p>
                <p className="text-sm font-semibold text-ink">{t.label}</p>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

export type { Ctx as TabCtx };
