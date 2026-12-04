"use client";

import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, CheckCircle2, CloudOff, LogIn, LogOut, MapPin, Wifi } from "lucide-react";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import type { TodayCard } from "@/lib/attendance/checkin";
import { cancelRequestAction, checkInAction, checkOutAction } from "@/lib/attendance/actions/staff";
import { formatDayCaps, formatHours, istClock12 } from "@/lib/attendance/time";
import { Badge, IconBadge, PlaceBadge } from "../ui";
import { useAct } from "../use-act";
import { useOnline } from "../pwa/AttPwa";

// ── Location ──────────────────────────────────────────────────────────────

type Fix = { lat: number; lng: number; accuracy: number };
type Loc = { state: "unknown" | "prompt" | "granted" | "denied" | "unavailable"; accuracy?: number };

/**
 * The last good position, kept on this device for 5 minutes (localStorage "att_last_location": lat, lng, accuracy, timestamp), so a
 * check-out soon after opening the app, or a retry, does not ask the phone again. Only a reading good enough to place the punch is kept.
 */
const LAST_LOCATION = "att_last_location";
const FRESH_MS = 5 * 60_000;
const GOOD_ENOUGH_M = 50;
const KEEP_IF_BETTER_THAN_M = 200;

function cachedFix(): Fix | null {
  try {
    const c = JSON.parse(localStorage.getItem(LAST_LOCATION) ?? "null") as { lat: number; lng: number; accuracy: number; timestamp: number } | null;
    if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lng) || Date.now() - c.timestamp > FRESH_MS || c.accuracy > KEEP_IF_BETTER_THAN_M) return null;
    return { lat: c.lat, lng: c.lng, accuracy: c.accuracy };
  } catch {
    return null;
  }
}
function keepFix(f: Fix) {
  try {
    if (f.accuracy <= KEEP_IF_BETTER_THAN_M) localStorage.setItem(LAST_LOCATION, JSON.stringify({ ...f, timestamp: Date.now() }));
  } catch {
    // private window: nothing kept
  }
}

/**
 * Where the phone is, for a punch (always from a tap, which iPhones need before they show the permission prompt). A position under 5
 * minutes old is reused. Otherwise the phone is watched for up to 10 seconds in high-accuracy mode: the first reading better than 50 m is
 * taken at once; else the best of up to three. A position is required to punch, except on the office network (the server decides).
 */
function locate(): Promise<{ fix: Fix | null; state: Loc["state"] }> {
  return new Promise((resolve) => {
    const cached = cachedFix();
    if (cached) return resolve({ fix: cached, state: "granted" });
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({ fix: null, state: "unavailable" });
    let best: Fix | null = null;
    let readings = 0;
    let done = false;
    let watch: number | null = null;
    const finish = (state: Loc["state"]) => {
      if (done) return;
      done = true;
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      clearTimeout(timer);
      if (best) keepFix(best);
      resolve({ fix: best, state: best ? "granted" : state });
    };
    const timer = setTimeout(() => finish("unavailable"), 10_000);
    watch = navigator.geolocation.watchPosition(
      (p) => {
        const f = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
        readings += 1;
        if (!best || f.accuracy < best.accuracy) best = f;
        if (f.accuracy < GOOD_ENOUGH_M || readings >= 3) finish("granted");
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) finish("denied");
        // a timed-out attempt: keep watching until our own 10 seconds are up
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

/** Asked once on this device before the phone's own location prompt, so people know why it is asked. */
const EXPLAINED = "att_location_explained";
const wasExplained = () => {
  try {
    return localStorage.getItem(EXPLAINED) === "1";
  } catch {
    return true;
  }
};
const isIos = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

// ── Offline queue ─────────────────────────────────────────────────────────
// A check-in or check-out tapped with no connection is kept on this device and sent when it reconnects. The time recorded is the moment it
// reaches the server (the server never takes a time from the phone), and it must still pass the usual checks then (a position, or the office
// network).

type Queued = { kind: "in" | "out"; userId: string; savedAt: number };
const QUEUE = "att-punch-queue";
const QUEUE_EVENT = "att-queue-change";
const readRaw = () => {
  try {
    return localStorage.getItem(QUEUE);
  } catch {
    return null;
  }
};
const writeQueue = (q: Queued | null) => {
  try {
    if (q) localStorage.setItem(QUEUE, JSON.stringify(q));
    else localStorage.removeItem(QUEUE);
  } catch {
    // private window: nothing kept
  }
  window.dispatchEvent(new Event(QUEUE_EVENT));
};
function useQueued(userId: string): Queued | null {
  const raw = useSyncExternalStore(
    (cb) => {
      window.addEventListener(QUEUE_EVENT, cb);
      window.addEventListener("storage", cb);
      return () => {
        window.removeEventListener(QUEUE_EVENT, cb);
        window.removeEventListener("storage", cb);
      };
    },
    readRaw,
    () => null,
  );
  return useMemo(() => {
    try {
      const q = raw ? (JSON.parse(raw) as Queued) : null;
      return q && q.userId === userId ? q : null;
    } catch {
      return null;
    }
  }, [raw, userId]);
}

const METHOD: Record<string, { label: string; icon: typeof Wifi }> = {
  ip: { label: "Office network", icon: Wifi },
  manual: { label: "Regularized", icon: MapPin },
};

function Line({ label, value, tone = "text-(--att-text)" }: { label: string; value: string; tone?: string }) {
  return (
    <p className="flex items-baseline justify-between gap-4 text-sm">
      <span className="text-gray-500">{label}</span>
      <span className={`font-bold tabular-nums ${tone}`}>{value}</span>
    </p>
  );
}

/**
 * The check-in card: today and the shift; check-in time, time worked (large), then Check In or Check Out, at any time. Once several sessions
 * a day are on (migration 0060), a check-out is followed by "Check In again", the day's sessions are listed and the time worked adds them up. A tap shows its result at once (it is saving); with no connection it is kept and sent on reconnecting.
 */
export function CheckInCard({ card, userId }: { card: TodayCard; userId: string }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const queued = useQueued(userId);
  const { act, pending: actPending } = useAct();
  const [saving, startSaving] = useTransition();
  const [locating, setLocating] = useState(false);
  /** The punch waiting for the one-time "why we ask for your location" note (before the phone's first prompt). */
  const [explain, setExplain] = useState<"in" | "out" | null>(null);
  const [loc, setLoc] = useState<Loc>({ state: "unknown" });
  /** What was just tapped, shown until the page's data catches up (optimistic). */
  const [local, setLocal] = useState<{ kind: "in" | "out"; at: number } | null>(null);
  // Starts at the server's time (so the first render matches the server's HTML), then follows the browser's clock every second.
  const [now, setNow] = useState(card.serverNow);

  const server = card.record;
  // The tap is shown only until the server's record has it.
  const showIn = local?.kind === "in" && !server?.checkIn;
  const showOut = local?.kind === "out" && !server?.checkOut;
  const checkIn = server?.checkIn ?? (showIn || queued?.kind === "in" ? new Date(local?.at ?? queued?.savedAt ?? now).toISOString() : null);
  // Checking in again after a check-out (several sessions a day): shown as checked in at once, until the server's record says so too.
  const reopened = card.multi && local?.kind === "in" && !!server?.checkOut && local.at > Date.parse(server.checkOut);
  const checkOut = reopened ? null : (server?.checkOut ?? (showOut ? new Date(local!.at).toISOString() : null));
  const open = !!checkIn && !checkOut;

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open]);

  // Location permission, for the hint under the button (where the browser can tell without asking).
  useEffect(() => {
    let live = true;
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((p) => {
        if (!live) return;
        setLoc((l) => (l.state === "unknown" ? { state: p.state === "granted" ? "granted" : p.state === "denied" ? "denied" : "prompt" } : l));
        p.onchange = () => live && setLoc({ state: p.state === "granted" ? "granted" : p.state === "denied" ? "denied" : "prompt" });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  /** Sends one punch. Returns "ok", "refused" (the server said no: shown) or "offline" (no connection: keep it). */
  const send = async (kind: "in" | "out"): Promise<"ok" | "refused" | "offline"> => {
    setLocating(true);
    const { fix, state } = await locate();
    setLocating(false);
    setLoc(fix ? { state: "granted", accuracy: Math.round(fix.accuracy) } : { state });
    try {
      const r = await (kind === "in" ? checkInAction(fix) : checkOutAction(fix));
      if (!r.ok) {
        toast.error(r.error);
        return "refused";
      }
      toast.success(r.data.message);
      return "ok";
    } catch {
      return "offline";
    }
  };

  const punch = (kind: "in" | "out", explained = false) => {
    // The phone has not been asked yet on this device: say why first (its own prompt follows from this tap).
    if (!explained && loc.state === "prompt" && !wasExplained()) {
      setExplain(kind);
      return;
    }
    setLocal({ kind, at: Date.now() });
    if (!navigator.onLine) {
      writeQueue({ kind, userId, savedAt: Date.now() });
      return;
    }
    startSaving(async () => {
      const r = await send(kind);
      if (r === "offline") writeQueue({ kind, userId, savedAt: Date.now() });
      else if (r === "refused") setLocal(null);
      else router.refresh();
    });
  };

  // Back online with a kept punch: send it now.
  const flush = useEffectEvent((q: Queued) => {
    startSaving(async () => {
      const r = await send(q.kind);
      if (r === "offline") return;
      writeQueue(null);
      if (r === "refused") setLocal(null);
      router.refresh();
    });
  });
  useEffect(() => {
    if (!online || !queued) return;
    const t = setTimeout(() => flush(queued), 800);
    return () => clearTimeout(t);
  }, [online, queued]);

  // Time worked: the finished sessions, plus the one running (from when it began to now, or to the check-out just tapped).
  const serverOpen = !!server?.checkIn && !server?.checkOut;
  const since = reopened ? local!.at : card.openSince ? Date.parse(card.openSince) : checkIn ? Date.parse(checkIn) : null;
  const running = since != null && (serverOpen || reopened || showIn) ? (showOut ? local!.at : now) - since : 0;
  const workedMs = (showIn ? 0 : card.closedWorkedMs) + Math.max(0, running);
  // The day's sessions, listed once there is more than one.
  const sessions = reopened ? [...card.sessions, { in: new Date(local!.at).toISOString(), out: null }] : card.sessions;
  const onLeave = card.leaveToday === "none";
  const done = !!checkOut;
  const busy = saving || locating || !!queued;
  const label = (idle: string) => (locating ? "Finding your location…" : saving ? "Saving…" : idle);

  const m = server?.method ? METHOD[server.method] : null;
  const marks = [
    card.kind !== "working" && <Badge key="k" tone="purple">{card.holidayName ?? "Weekly off"}</Badge>,
    card.wfhApproved && <Badge key="w" tone="teal">WFH approved</Badge>,
    card.leaveToday && <Badge key="l" tone="blue">{card.leaveToday === "none" ? "On leave" : `Leave: ${card.leaveToday} half`}</Badge>,
    server?.isLate && <Badge key="la" tone="amber">Late</Badge>,
    server?.isEarlyOut && <Badge key="e" tone="amber">Early out</Badge>,
    server?.isExtraWork && <Badge key="x" tone="purple">Extra work</Badge>,
  ].filter(Boolean);

  // One small line under the box while the browser has not been given location (hidden once it has).
  const needLocation = (!done || (card.multi && !onLeave)) && !queued && (loc.state === "prompt" || loc.state === "denied" || loc.state === "unavailable");
  const howTo =
    loc.state === "denied"
      ? isIos()
        ? "On iPhone: Settings → Privacy & Security → Location Services → Safari Websites (or this app) → While Using."
        : "On Android: tap the lock icon by the address, or Settings → Apps → Chrome → Permissions → Location → Allow."
      : loc.state === "unavailable"
        ? "Turn on location (GPS) and try again. On the office Wi-Fi you can still check in."
        : undefined;
  const firstIn = sessions[0]?.in ?? checkIn;
  const lastOut = checkOut;

  return (
    <>
    <section className="att-card att-checkin">
      <div className="grid gap-4 p-4 sm:p-5 md:grid-cols-[1fr_1fr_auto] md:items-center md:gap-6">
        <div className="flex items-start gap-3">
          <IconBadge icon={CalendarDays} tone="green" size={18} />
          <div className="min-w-0">
            <p className="text-base font-extrabold tracking-wide text-[var(--att-primary)]">{formatDayCaps(card.today)}</p>
            <p className="text-sm text-gray-500">
              {card.shift.name} shift · {card.shift.startTime}–{card.shift.endTime}
            </p>
            {marks.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5">{marks}</div>}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1 md:border-l md:border-[var(--att-line)] md:pl-6">
          <Line label="Check In" value={checkIn ? istClock12(checkIn) : "—"} />
          <Line label="Check Out" value={checkOut ? istClock12(checkOut) : "—"} />
          {(server?.place || done) && (
            <p className="mt-1 flex flex-wrap items-center gap-1.5" data-testid="checkin-place">
              {server?.place && <PlaceBadge place={server.place} area={server.area} distanceM={server.area ? null : server.distanceM} />}
              {done && <Badge tone="grey">Out</Badge>}
              {m && (
                <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                  <m.icon size={12} aria-hidden /> {m.label}
                </span>
              )}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 md:items-end">
          {queued ? (
            <span className="att-queued">
              <CloudOff size={18} aria-hidden /> {queued.kind === "in" ? "Check-in" : "Check-out"} saved: sent when you are back online
            </span>
          ) : done && card.multi && !onLeave ? (
            // Checked out, and several sessions a day are on: check in again (out for a meeting, back later).
            <button type="button" onClick={() => punch("in")} disabled={busy} className="att-btn-in">
              <LogIn size={18} aria-hidden /> {label("Check In again")}
            </button>
          ) : done ? (
            <span className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--att-primary-tint)] px-5 py-3 text-sm font-bold text-[var(--att-primary-2)]">
              <CheckCircle2 size={18} aria-hidden /> Done for today
            </span>
          ) : open ? (
            <>
              {/* Check-out is open at any time (a short day is still marked early out). */}
              <button type="button" onClick={() => punch("out")} disabled={busy} className="att-btn-in">
                <LogOut size={18} aria-hidden /> {label("Check Out")}
              </button>
              {card.early?.status === "pending" && (
                <p className="text-center text-xs text-[#b45309] md:max-w-[16rem] md:text-right">
                  Early check-out asked, waiting for {card.approver.replace(/ \(.*\)$/, "")}.{" "}
                  <button type="button" className="att-link-btn" disabled={actPending} onClick={() => act(() => cancelRequestAction("early", card.early!.id))}>
                    Withdraw
                  </button>
                </p>
              )}
            </>
          ) : (
            <button type="button" onClick={() => punch("in")} disabled={busy || onLeave} className="att-btn-in">
              <LogIn size={18} aria-hidden /> {label("Check In")}
            </button>
          )}
        </div>
      </div>
      {(onLeave || (card.kind !== "working" && !server)) && (
        <p className="rounded-b-2xl border-t border-[var(--att-line)] bg-(--att-bg) px-4 py-2.5 text-xs text-gray-500 sm:px-5">
          {onLeave ? "You are on leave today. Cancel the leave on the Leave page if you are working." : "Today is not a working day: checking in records extra work, which you can claim as a comp-off."}
        </p>
      )}
    </section>

    {needLocation && (
      <p className="-mt-3 flex items-center gap-1.5 px-1 text-xs text-gray-500" data-testid="location-hint" title={howTo}>
        <MapPin size={13} className="shrink-0" aria-hidden /> Allow location access for attendance{howTo ? `. ${howTo}` : ""}
      </p>
    )}

    <section className="att-card p-4 sm:p-5" aria-labelledby="att-today-heading">
      <h2 id="att-today-heading" className="mb-3 text-base font-bold text-(--att-text)">
        Today
      </h2>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-gray-500">Time worked</dt>
          <dd className="font-bold tabular-nums text-(--att-text)">{checkIn ? formatHours(workedMs / 3_600_000) : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">First check-in</dt>
          <dd className="font-bold tabular-nums text-(--att-text)">{firstIn ? istClock12(firstIn) : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Last check-out</dt>
          <dd className="font-bold tabular-nums text-(--att-text)">{lastOut ? istClock12(lastOut) : open ? "Still in" : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">{sessions.length > 1 ? "Sessions" : "Where"}</dt>
          <dd className="flex flex-wrap items-center gap-1.5 font-bold text-(--att-text)">
            {sessions.length > 1 && <span className="tabular-nums">{sessions.length}</span>}
            {server?.place ? <PlaceBadge place={server.place} area={null} distanceM={null} /> : sessions.length > 1 ? null : "—"}
          </dd>
        </div>
      </dl>
    </section>
      {explain && (
        <Modal title="Allow your location" onClose={() => setExplain(null)}>
          <p className="text-sm text-gray-600">
            MCCIA People records where you check in and out: within {card.officeRadiusM} m of the office (or on the office Wi-Fi) counts as in office. Your
            phone will now ask for your location. Choose <b>Allow</b> (on iPhone: <b>Allow While Using App</b>; on Android: keep <b>Precise</b> on) so it does not
            ask every time.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExplain(null)}>Not now</button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                try {
                  localStorage.setItem(EXPLAINED, "1");
                } catch {
                  // private window
                }
                const kind = explain;
                setExplain(null);
                punch(kind, true);
              }}
            >
              Allow location and {explain === "in" ? "check in" : "check out"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
