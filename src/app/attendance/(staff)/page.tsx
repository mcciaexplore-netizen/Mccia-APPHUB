import Link from "next/link";
import { CalendarDays, History } from "lucide-react";
import { CheckInCard } from "@/components/attendance/home/CheckInCard";
import { Feed } from "@/components/attendance/home/Feed";
import { TodayBoardView } from "@/components/attendance/TodayBoardView";
import { Card, DayBadge, PageHeader } from "@/components/attendance/ui";
import { requireMember } from "@/lib/attendance/dal";
import { todayCard } from "@/lib/attendance/checkin";
import { personDays } from "@/lib/attendance/days";
import { feed, todayBoard } from "@/lib/attendance/overview";
import { pendingCountFor } from "@/lib/attendance/approvals";
import { planLabel, type DayView } from "@/lib/attendance/calendar";
import { addDays, formatDayShort, formatHours, formatLongDate, greetingFor, istClock, istDay, istMinutes, weekdayName } from "@/lib/attendance/time";

export const metadata = { title: "Attendance · MCCIA App Hub" };

/** The colour of a day in the work schedule: green working, grey weekly off, purple holiday, blue leave, teal WFH, amber half-day leave. */
function planTone(v: DayView): { dot: string; text: string } {
  if (v.leave?.half === "none") return { dot: "var(--att-info)", text: "text-[var(--att-info)]" };
  if (v.kind === "holiday") return { dot: "var(--att-purple)", text: "text-[var(--att-purple)]" };
  if (v.kind === "weekly_off") return { dot: "var(--att-text-muted)", text: "text-gray-500" };
  if (v.leave) return { dot: "var(--att-amber)", text: "text-[#b45309]" };
  if (v.wfh) return { dot: "var(--att-teal)", text: "text-[#0f766e]" };
  return { dot: "var(--att-primary)", text: "text-[var(--att-primary-2)]" };
}

/** "Good morning" → "Good Morning"; the late-night greeting reads as evening. */
const greeting = (min: number) => greetingFor(min).replace("Good night", "Good evening").replace(/ (\w)/, (_, c: string) => ` ${c.toUpperCase()}`);

/**
 * Home, top to bottom: the greeting and date; the check-in box, the location line (only while location is not allowed) and Today (from
 * CheckInCard); announcements; the work schedule; recent activity. Who is where today (the Team board) is still at /attendance?tab=team.
 */
export default async function HomePage({ searchParams }: PageProps<"/attendance">) {
  const user = await requireMember();
  const sp = await searchParams;
  const today = istDay();

  if (sp.tab === "team") {
    const board = await todayBoard();
    return (
      <>
        <PageHeader title="Team today" subtitle="Who is in the office, working from home, on leave, or not in yet." />
        <TodayBoardView board={board} />
      </>
    );
  }

  const [card, ahead, recent, f, waiting] = await Promise.all([
    todayCard(user.id),
    personDays(user.id, today, addDays(today, 6)),
    personDays(user.id, addDays(today, -7), addDays(today, -1)),
    feed(user.id),
    pendingCountFor(user.id),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-bold text-(--att-text) sm:text-2xl">
          {greeting(istMinutes())}, {user.name.split(/\s+/)[0]} <span aria-hidden>👋</span>
        </h1>
        <p className="mt-0.5 text-sm text-gray-500">{formatLongDate(today)}</p>
      </header>
      {waiting > 0 && (
        <Link href="/attendance/more/approvals" className="att-card flex items-center justify-between gap-3 border-[var(--att-amber)] bg-[var(--att-amber-tint)] px-5 py-3 text-sm font-semibold text-[#92400e]">
          {waiting} request{waiting === 1 ? "" : "s"} from your team waiting for you <span aria-hidden>→</span>
        </Link>
      )}

      {/* The check-in box, the location line and Today. */}
      <CheckInCard card={card} userId={user.id} />

      <Feed today={f.today} upcoming={f.upcoming} announcements={f.announcements} wishesForMe={f.wishesForMe} />

      <Card
        title="Work Schedule – Next 7 Days"
        icon={CalendarDays}
        iconTone="green"
        actions={
          <Link href="/attendance/more/summary" className="text-sm font-semibold text-[var(--att-primary)] hover:underline">
            View Calendar →
          </Link>
        }
        pad={false}
      >
        <ul className="divide-y divide-[var(--att-line)]">
          {ahead.views.map((v) => {
            const t = planTone(v);
            return (
              <li key={v.day} className="flex items-center gap-4 px-5 py-3 text-sm">
                <span className="att-day-pill">{weekdayName(v.day)}</span>
                <span className="w-16 shrink-0 font-semibold text-(--att-text)">{formatDayShort(v.day).split(" ").slice(1).join(" ")}</span>
                <span className={`flex min-w-0 flex-1 items-center gap-2 font-medium ${t.text}`}>
                  <span className="att-dot" style={{ background: t.dot }} aria-hidden />
                  <span className="truncate">{planLabel(v)}</span>
                </span>
                {v.day === today && <span className="text-xs font-semibold text-gray-400">Today</span>}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Recent activity" subtitle="Your last 5 days" icon={History} iconTone="grey" pad={false}>
        <ul className="divide-y divide-[var(--att-line)]">
          {[...recent.views]
            .reverse()
            .slice(0, 5)
            .map((v) => (
              <li key={v.day} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="w-24 shrink-0 font-semibold text-(--att-text)">{formatDayShort(v.day)}</span>
                <DayBadge view={v} />
                <span className="flex-1 text-right tabular-nums text-gray-500">
                  {v.record?.checkIn ? `${istClock(v.record.checkIn)} – ${v.record.checkOut ? istClock(v.record.checkOut) : "?"}` : ""}
                  {v.record?.hoursWorked != null ? ` · ${formatHours(v.record.hoursWorked)}` : ""}
                </span>
              </li>
            ))}
        </ul>
      </Card>
    </div>
  );
}
