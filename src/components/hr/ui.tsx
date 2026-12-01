import type { ReactNode } from "react";

/** Small shared pieces of the HR pages, on the hub's tokens (so they follow dark mode). Safe on both server and client. */

export type Tone = "neutral" | "blue" | "green" | "amber" | "red" | "purple" | "teal";
const TONES: Record<Tone, string> = {
  neutral: "bg-alt text-muted border-line",
  blue: "bg-blue-tint text-primary border-blue-tint-line",
  green: "bg-green-tint text-brand-green-text border-green-tint-line",
  amber: "bg-[rgba(217,119,6,0.12)] text-[#b45309] border-[rgba(217,119,6,0.25)]",
  red: "bg-red-tint text-brand-red border-red-tint-line",
  purple: "bg-purple-tint text-brand-purple border-purple-tint-line",
  teal: "bg-[rgba(13,148,136,0.12)] text-[#0f766e] border-[rgba(13,148,136,0.25)]",
};

export function Badge({ tone = "neutral", title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}

const BADGE_TONE = { Active: "green", Inactive: "neutral", Intern: "blue", Consultant: "purple" } as const;
export const StatusBadge = ({ badge, title }: { badge: keyof typeof BADGE_TONE; title?: string }) => <Badge tone={BADGE_TONE[badge]} title={title}>{badge}</Badge>;

/** Attendance's colour keys (calendar.ts STATUS_TONE) as badge tones. */
export const dayTone = (t: string): Tone => (t === "grey" || t === "none" ? "neutral" : (t as Tone));

export function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[12px] border border-line bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-[12px] border border-line bg-white p-4">
      <p className="label-xs">{label}</p>
      <p className="mt-1 text-2xl font-bold text-ink">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-subtle">{hint}</p>}
    </div>
  );
}

/** A horizontal bar per item, scaled to `max`. */
export function Bars({ items, max, format = (n) => String(n), empty = "Nothing to show yet." }: { items: { label: string; value: number | null; note?: string }[]; max: number; format?: (n: number) => string; empty?: string }) {
  if (!items.some((i) => i.value != null)) return <p className="text-sm text-subtle">{empty}</p>;
  return (
    <ul className="space-y-2">
      {items.map((i, n) => (
        <li key={`${i.label}-${n}`} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate text-muted">{i.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-alt">
            {i.value != null && <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, Math.min(100, (i.value / (max || 1)) * 100))}%` }} />}
          </span>
          <span className="text-right font-semibold text-ink" title={i.note}>{i.value == null ? "—" : format(i.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export const fmtDay = (d: string | null | undefined) =>
  d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";
export const fmtMoment = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
