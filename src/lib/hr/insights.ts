import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rowsOf } from "@/lib/recruitment/db";
import { personDays } from "@/lib/attendance/days";
import { tally } from "@/lib/attendance/summary";
import { balancesFor, myLeaveRequests } from "@/lib/attendance/leave";
import { STATUS_LABEL as DAY_LABEL, STATUS_TONE } from "@/lib/attendance/calendar";
import { istClock, istDay, monthRange, shiftMonth } from "@/lib/attendance/time";
import { auditTrail, listRows, readSection, type AuditItem } from "./profile";

/**
 * The read-only tabs (Attendance, Leave, HR Administration, Reports), built on what Attendance already records (its tables and its own
 * day-by-day rules, so these numbers match Attendance Admin's) and on the HR records.
 */

const dayStr = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export type DayCell = { day: string; status: string; label: string; tone: string; checkIn: string | null; checkOut: string | null; late: boolean; earlyOut: boolean; wfh: boolean; note: string | null };

export async function attendanceMonth(userId: string, month: string) {
  const { from, to } = monthRange(month);
  const { views } = await personDays(userId, from, to);
  const days: DayCell[] = views.map((v) => ({
    day: v.day,
    status: v.status,
    label: DAY_LABEL[v.status],
    tone: STATUS_TONE[v.status],
    checkIn: v.record?.checkIn ? istClock(v.record.checkIn) : null,
    checkOut: v.record?.checkOut ? istClock(v.record.checkOut) : null,
    late: !!v.record?.isLate,
    earlyOut: !!v.record?.isEarlyOut,
    wfh: v.wfh,
    note: v.holidayName ?? (v.leave ? `${v.leave.typeName}${v.leave.half !== "none" ? ` (${v.leave.half} half)` : ""}` : v.missedCheckout ? "No check-out" : null),
  }));
  const corrections = rowsOf<{ id: string; date: unknown; missed: string; requestedCheckin: string | null; requestedCheckout: string | null; reason: string; status: string; remark: string | null; createdAt: unknown; isFuture: boolean }>(await db.execute(sql`
    select id, date, missed::text as missed, requested_checkin as "requestedCheckin", requested_checkout as "requestedCheckout", reason, status::text as status,
      approver_remark as remark, created_at as "createdAt", is_future as "isFuture"
    from att_regularization_requests where user_id = ${userId} order by created_at desc limit 50`)).map((r) => ({ ...r, date: dayStr(r.date)!, createdAt: new Date(String(r.createdAt)).toISOString() }));
  return { days, summary: tally(views), corrections, today: istDay() };
}

export async function leaveOverview(userId: string, year: number) {
  const [balances, history] = await Promise.all([balancesFor(userId, year), myLeaveRequests(userId, 200)]);
  return {
    balances: balances.map((b) => ({ name: b.type.name, color: b.type.color, entitled: b.entitled + b.carried + b.adjusted, booked: b.booked, pending: b.pending, balance: b.balance, compoff: b.type.isCompoff })),
    history: history.map((h) => ({ id: h.id, typeName: h.typeName, color: h.color, startDate: h.startDate, endDate: h.endDate, halfDay: h.halfDay, days: h.days, reason: h.reason, status: h.status, remark: h.remark, createdAt: h.createdAt.toISOString() })),
  };
}

/** HR Administration: tracking dates, and the history read back from the audit trail. */
export async function adminOverview(userId: string) {
  const [employment, intern, consultant, trail] = await Promise.all([readSection(userId, "employment"), readSection(userId, "intern"), readSection(userId, "consultant"), auditTrail(userId)]);
  const pick = (labels: string[]) =>
    trail.flatMap((a) =>
      Object.entries(a.changes)
        .filter(([k, v]) => labels.includes(k) && v !== true)
        .map(([k, v]) => ({ at: a.createdAt, by: a.actorName, field: k, from: (v as { from: string }).from, to: (v as { to: string }).to })),
    );
  const today = istDay();
  const probation = {
    joiningDate: (employment.joiningDate as string) ?? null,
    probationPeriod: (employment.probationPeriod as string) ?? null,
    confirmationDate: (employment.confirmationDate as string) ?? null,
    status: employment.employmentStatus as string,
    state: employment.confirmationDate
      ? (employment.confirmationDate as string) <= today ? "Confirmed" : "Confirmation due"
      : employment.employmentStatus === "probation" ? "On probation" : "Not tracked",
  };
  const contracts = [
    ...(consultant.contractStart || consultant.contractEnd || consultant.renewalDate
      ? [{ kind: "Consultant contract", start: (consultant.contractStart as string) ?? null, end: (consultant.contractEnd as string) ?? null, renewal: (consultant.renewalDate as string) ?? null }]
      : []),
    ...(intern.startDate || intern.endDate ? [{ kind: "Internship", start: (intern.startDate as string) ?? null, end: (intern.endDate as string) ?? null, renewal: null }] : []),
    ...(employment.endDate ? [{ kind: "Employment", start: (employment.joiningDate as string) ?? null, end: employment.endDate as string, renewal: null }] : []),
  ];
  return {
    branchTransfers: pick(["Branch / office location"]),
    departmentTransfers: pick(["Department"]),
    statusChanges: pick(["Employment status", "Employment type", "Designation"]),
    probation,
    contracts,
    trail: trail as AuditItem[],
  };
}

/** Reports: the last 12 months' attendance, this year's leave, ratings and salary over time, and the tenure timeline. */
export async function reportData(userId: string) {
  const thisMonth = istDay().slice(0, 7);
  const first = shiftMonth(thisMonth, -11);
  const { views } = await personDays(userId, monthRange(first).from, monthRange(thisMonth).to);
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(first, i)).map((m) => {
    const t = tally(views.filter((v) => v.day.startsWith(m)));
    const counted = t.present + t.wfh + t.absent;
    return { month: m, workingDays: t.workingDays, present: t.present + t.wfh, counted, rate: counted > 0 ? Math.round(((t.present + t.wfh) / counted) * 1000) / 10 : null };
  });
  const totals = months.reduce((a, m) => ({ present: a.present + m.present, counted: a.counted + m.counted }), { present: 0, counted: 0 });
  const year = Number(thisMonth.slice(0, 4));
  const [leave, reviews, appraisals, salary, promotions, employment, trail] = await Promise.all([
    balancesFor(userId, year),
    listRows(userId, "review"),
    listRows(userId, "appraisal"),
    listRows(userId, "salary_history"),
    listRows(userId, "promotion"),
    readSection(userId, "employment"),
    auditTrail(userId),
  ]);
  const paid = leave.filter((b) => !b.type.isCompoff);
  const entitled = paid.reduce((a, b) => a + b.entitled + b.carried + b.adjusted, 0);
  const used = paid.reduce((a, b) => a + b.booked, 0);
  const ratings = [...reviews, ...appraisals]
    .filter((r) => r.values.rating != null)
    .map((r) => ({ label: String(r.values.period ?? r.values.reviewDate ?? ""), date: String(r.values.reviewDate ?? r.createdAt.slice(0, 10)), rating: Number(r.values.rating) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const salaryPoints = salary.map((r) => ({ date: String(r.values.effectiveDate), ctc: Number(r.values.newCtc), kind: String(r.values.kind) })).sort((a, b) => a.date.localeCompare(b.date));
  const timeline = [
    ...(employment.joiningDate ? [{ date: employment.joiningDate as string, label: "Joined" }] : []),
    ...(employment.confirmationDate ? [{ date: employment.confirmationDate as string, label: "Confirmed" }] : []),
    ...promotions.map((p) => ({ date: String(p.values.reviewDate), label: `Promoted to ${p.values.toDesignation}` })),
    ...salaryPoints.map((p) => ({ date: p.date, label: p.kind === "increment" ? "Increment" : "Salary revision" })),
    ...trail.flatMap((a) =>
      Object.entries(a.changes)
        .filter(([k, v]) => (k === "Department" || k === "Branch / office location") && v !== true)
        .map(([k, v]) => ({ date: a.createdAt.slice(0, 10), label: `${k === "Department" ? "Department" : "Branch"}: ${(v as { to: string }).to}` })),
    ),
    ...(employment.endDate ? [{ date: employment.endDate as string, label: "Employment ends" }] : []),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const joined = (employment.joiningDate as string) ?? null;
  const tenureDays = joined ? Math.max(0, Math.round((Date.parse(`${istDay()}T00:00:00Z`) - Date.parse(`${joined}T00:00:00Z`)) / 86_400_000)) : null;
  return {
    months,
    attendanceRate: totals.counted > 0 ? Math.round((totals.present / totals.counted) * 1000) / 10 : null,
    leave: { year, entitled, used, utilisation: entitled > 0 ? Math.round((used / entitled) * 1000) / 10 : null, lines: paid.map((b) => ({ name: b.type.name, entitled: b.entitled + b.carried + b.adjusted, used: b.booked })) },
    ratings,
    salaryPoints,
    timeline,
    tenureDays,
  };
}
