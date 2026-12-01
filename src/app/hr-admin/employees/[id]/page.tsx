import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BookOpen, Briefcase, CalendarCheck, CalendarDays, ChartColumn, FileText, GraduationCap, Handshake, IdCard, IndianRupee, Landmark, Laptop, LogOut, School,
  ShieldCheck, TrendingUp, User, type LucideIcon,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { BackLink } from "@/components/BackLink";
import { PhotoButton } from "@/components/hr/bits";
import { StatusBadge } from "@/components/hr/ui";
import { isUuid, requireProfile } from "@/lib/hr/dal";
import { SELF_SECTIONS, STATUS_LABEL, TYPE_LABEL, profileCompletion } from "@/lib/hr/fields";
import { employeeHead, lookups, readSection } from "@/lib/hr/profile";
import { isMonth, istDay } from "@/lib/attendance/time";
import { AdminTab, AttendanceTab, DocumentsTab, LeaveTab, ListTab, PerformanceTab, ReportsTab, SalaryTab, SectionTab, type TabCtx } from "./tabs";

export const metadata = { title: "Employee profile · HR Admin" };

type Tab = { key: string; label: string; icon: LucideIcon; /** The access key (dal.ts); on their own profile a person sees only SELF_SECTIONS. */ access: string };

const TABS: Tab[] = [
  { key: "personal", label: "Personal", icon: User, access: "personal" },
  { key: "employment", label: "Employment", icon: Briefcase, access: "employment" },
  { key: "education", label: "Education", icon: GraduationCap, access: "education" },
  { key: "identity", label: "Government & ID", icon: IdCard, access: "identity" },
  { key: "bank", label: "Bank", icon: Landmark, access: "bank" },
  { key: "salary", label: "Salary", icon: IndianRupee, access: "salary" },
  { key: "intern", label: "Intern", icon: School, access: "intern" },
  { key: "consultant", label: "Consultant", icon: Handshake, access: "consultant" },
  { key: "attendance", label: "Attendance", icon: CalendarCheck, access: "attendance" },
  { key: "leave", label: "Leave", icon: CalendarDays, access: "leave" },
  { key: "documents", label: "Documents", icon: FileText, access: "documents" },
  { key: "performance", label: "Performance", icon: TrendingUp, access: "performance" },
  { key: "assets", label: "Assets", icon: Laptop, access: "assets" },
  { key: "training", label: "Training", icon: BookOpen, access: "training" },
  { key: "exit", label: "Exit", icon: LogOut, access: "exit" },
  { key: "admin", label: "HR Administration", icon: ShieldCheck, access: "admin-log" },
  { key: "reports", label: "Reports", icon: ChartColumn, access: "reports" },
];

/**
 * One person's HR profile: a header and up to 17 tabs. Intern and Consultant show for that employment type only, Exit once the status is
 * Exited. HR Admin edits each tab in place; the Super / Support Admin see them all, read only. A person on their own profile sees four tabs:
 * Personal (which they fill in themselves, with a completion banner until it is done), Employment, Attendance and Leave (read only).
 */
export default async function EmployeeProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { viewer, self } = await requireProfile(id);
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const [head, l] = await Promise.all([employeeHead(id), lookups()]);
  if (!head) notFound();

  const tabs = TABS.filter((t) =>
    (!self || SELF_SECTIONS.includes(t.access)) &&
    (t.key !== "intern" || head.type === "intern") &&
    (t.key !== "consultant" || head.type === "consultant") &&
    (t.key !== "exit" || head.status === "exited"));
  const tab = tabs.find((t) => t.key === one("tab")) ?? tabs[0];
  const today = istDay();
  const month = isMonth(one("month")) && one("month")! <= today.slice(0, 7) ? one("month")! : today.slice(0, 7);
  const yearParam = Number(one("year"));
  const year = Number.isInteger(yearParam) && yearParam >= 2000 && yearParam <= Number(today.slice(0, 4)) ? yearParam : Number(today.slice(0, 4));
  const c: TabCtx = { id, viewer, self, l, month, year, edit: one("edit") === "1" };
  const completion = self ? profileCompletion(await readSection(id, "personal")) : null;

  let body: React.ReactNode;
  switch (tab.key) {
    case "salary": body = <SalaryTab c={c} />; break;
    case "performance": body = <PerformanceTab c={c} />; break;
    case "assets": body = <ListTab c={c} kind="asset" />; break;
    case "training": body = <ListTab c={c} kind="training" />; break;
    case "documents": body = <DocumentsTab c={c} />; break;
    case "attendance": body = <AttendanceTab c={c} />; break;
    case "leave": body = <LeaveTab c={c} />; break;
    case "admin": body = <AdminTab c={c} />; break;
    case "reports": body = <ReportsTab c={c} />; break;
    default: body = <SectionTab c={c} section={tab.key as "personal"} />;
  }

  return (
    <div className="space-y-5">
      {viewer.canViewAll ? <BackLink href="/hr-admin/employees" label="Employees" history /> : <BackLink href="/" label="App Hub" />}
      <header className="flex flex-col gap-4 rounded-[12px] border border-line bg-white p-5 sm:flex-row sm:items-center">
        <Avatar name={head.name} src={head.avatarUrl} size={76} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-bold text-ink">{head.name}</h1>
            <StatusBadge badge={head.badge} title={STATUS_LABEL[head.status]} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {[head.code ? `ID ${head.code}` : null, head.designation, head.department, TYPE_LABEL[head.type]].filter(Boolean).join(" · ") || "No employment details yet"}
          </p>
          <p className="text-xs text-subtle">{head.email}{head.phone ? ` · ${head.phone}` : ""}</p>
        </div>
        {viewer.canEdit && <PhotoButton employeeId={id} hasPhoto={!!head.avatarUrl} />}
      </header>
      {completion && completion.percent < 100 && (
        <div className="flex flex-col gap-3 rounded-[12px] border border-blue-tint-line bg-blue-tint p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ink">Complete your profile — HR needs your personal details. {completion.percent}% complete.</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuenow={completion.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion">
              <div className="h-full rounded-full bg-primary" style={{ width: `${completion.percent}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-muted">Still missing: {completion.missing.join(", ")}</p>
          </div>
          <Link href={`/hr-admin/employees/${id}?tab=personal&edit=1`} className="btn btn-primary btn-sm shrink-0">Fill now</Link>
        </div>
      )}
      {self && <p className="text-xs text-subtle">Your own HR profile. You can fill in your personal details; employment details are kept by HR (ask the HR Admin to change them).</p>}
      <nav aria-label="Profile sections" className="-mx-1 overflow-x-auto pb-1">
        <ul className="flex min-w-max gap-1 px-1">
          {tabs.map((t) => {
            const on = t.key === tab.key;
            const Icon = t.icon;
            return (
              <li key={t.key}>
                <Link
                  href={`/hr-admin/employees/${id}?tab=${t.key}`}
                  aria-current={on ? "page" : undefined}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${on ? "border-primary bg-blue-tint text-primary" : "border-line bg-white text-ink hover:bg-alt"}`}
                >
                  <Icon size={15} aria-hidden /> {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div key={`${tab.key}-${month}-${year}-${c.edit ? "edit" : "view"}`}>{body}</div>
    </div>
  );
}
