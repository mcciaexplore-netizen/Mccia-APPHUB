/**
 * How far a catch-up (a backfill, or a long gap after the sync was stopped) has got, as whole days: "day 11 of 26". Shared by the
 * Integrations message and the bottom-right sync note, so both count the same way. No server code: the note is a client component.
 */
const DAY_MS = 24 * 3600_000;

export function catchUpDays(until?: string | null, since?: string | null, now = Date.now()): { day: number; of: number } | null {
  const u = until ? Date.parse(until) : NaN;
  const s = since ? Date.parse(since) : NaN;
  if (Number.isNaN(u) || Number.isNaN(s) || u < s) return null;
  const of = Math.max(1, Math.ceil((now - s) / DAY_MS));
  const day = Math.min(of, Math.max(1, Math.ceil((u - s) / DAY_MS)));
  return { day, of };
}
