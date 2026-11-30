"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { useToast } from "@/components/Toast";

/**
 * Keeps the driver app current while it is open: every 30 seconds (and at once when the app comes back on screen) it asks for the driver's
 * rides still to do. A ride that was not there before is a new assignment: a soft chime, "New ride assigned: pickup → drop", and the page
 * redraws with it, with no reload. A ride that left the list (reassigned to someone else, or cancelled) just redraws the page. The first
 * answer is the starting point, never an alert. Shows when it last checked. Nothing runs while the app is hidden.
 */

const EVERY_MS = 30_000;
type OpenRide = { id: string; status: string; pickup: string; dropoff: string };

/** A soft two-note chime, made in the browser (no sound file). Browsers allow it once the driver has tapped the app; otherwise it stays silent. */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const note = (freq: number, at: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.5);
    };
    note(784, 0);
    note(1046, 0.18);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 1200);
  } catch {
    // no sound on this device: the message still shows
  }
}

function ago(at: number | null, now: number): string {
  if (!at) return "Checking for new rides…";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "Updated just now";
  const m = Math.round(s / 60);
  return m < 60 ? `Updated ${m} min ago` : `Updated ${Math.floor(m / 60)} h ago`;
}

export function DriverRideWatcher() {
  const router = useRouter();
  const toast = useToast();
  // useToast gives a new object on every render: kept in a ref so the 30-second loop is set up once, not on every redraw.
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  });
  const known = useRef<Map<string, OpenRide> | null>(null);
  const busy = useRef(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);

  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const res = await fetch("/api/cabs/driver/rides", { cache: "no-store" });
      if (!res.ok) {
        setFailed(true);
        return;
      }
      const rides = ((await res.json()) as { rides: OpenRide[] }).rides;
      const before = known.current;
      known.current = new Map(rides.map((r) => [r.id, r]));
      setFailed(false);
      setCheckedAt(Date.now());
      if (!before) return; // the starting point
      const added = rides.filter((r) => !before.has(r.id) && r.status === "assigned");
      const changed = added.length > 0 || rides.length !== before.size || rides.some((r) => before.get(r.id)?.status !== r.status);
      if (added.length) {
        chime();
        for (const r of added) toastRef.current.success(`New ride assigned: ${r.pickup} → ${r.dropoff}`);
      }
      if (changed) router.refresh();
    } catch {
      setFailed(true); // offline for a moment: the next check tries again
    } finally {
      busy.current = false;
    }
  }, [router]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const loop = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") await check();
      if (!stopped) timer = setTimeout(loop, EVERY_MS);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      void loop();
    };
    void loop();
    document.addEventListener("visibilitychange", onVisible);
    const clock = setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(clock);
    };
  }, [check]);

  return (
    <p className="flex items-center justify-end gap-1.5 text-xs text-subtle" role="status" aria-live="polite" data-driver-refresh>
      <RefreshCw size={12} aria-hidden />
      {failed ? "Can't check for new rides right now. Trying again…" : ago(checkedAt, now)}
    </p>
  );
}
