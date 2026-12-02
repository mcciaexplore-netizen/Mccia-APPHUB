"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import styles from "./designer-mascot.module.css";

/**
 * DesignerMascot: Sourabh Sir, living on the "Request a Design" page (/design/request). He stands on the top edge of the page's first
 * card (the "What do you need?" container) beside the heading, walks along it and back, greets the visitor once, and rests.
 *
 * Built from the real-photo turnaround in public/mascot/photos/ (scripts/prepare-mascot-photos.mjs): front, 45°, right profile, back
 * three-quarters, back, and left profile, all cut to one box so he keeps his size and place between frames. With those:
 *   - every turn is real: front → 45° → right profile, and the right-edge turnaround goes right → back ¾ → back → back ¾ → left (the
 *     left-to-front turn passes a mirrored 45° frame: there is no 315° photo)
 *   - walking is in true profile (right-facing photo going right, left-facing photo going left): the photo is split at the hips and the
 *     legs (a near and a shaded far leg) swing from the hip in step with the distance walked, so his feet do not slide
 * What the photos cannot give (no sitting, walk-cycle, wave, blink or mouth frames exist yet) is listed in MISSING below and in the console:
 * sitting is shown standing (breathing), the wave is the front pose with the greeting, and the arms do not swing while walking.
 *
 * A state machine runs it (STATES, one at a time; each knows how long it lasts or where it walks to, and what comes next). One
 * requestAnimationFrame loop, paused while the tab is hidden or the card is off screen. He never takes clicks. Reduced motion: he stands
 * still beside the heading. Switch him off with NEXT_PUBLIC_DESIGN_MASCOT=off (or enabled={false}).
 */

export const MASCOT_CONFIG = {
  heightPx: 110, // standing height on desktop (100–120)
  minWalkPx: 180, // less room than this between the heading and the card's right edge: he stays put
  sitMs: 3000,
  standUpMs: 1000,
  turn90Ms: 500,
  turnaroundMs: 1000,
  noticeMs: 500,
  greetMs: 3000,
  lowerHandMs: 300,
  stopMs: 250,
  sitDownMs: 1000,
  restMs: [15000, 30000] as const,
  speedPxPerS: 55,
  legSwingDeg: 20, // hip swing each way
  kneeBendDeg: 28, // the shin folds back this far as the leg swings forward
  armSwingDeg: 20, // the near arm, from the shoulder, against the near leg
  elbowBendDeg: 22, // the forearm bends forward as the arm swings forward
  greeting: "Hi! Aagaye aap?",
  celebrateMs: 3000,
  celebration: "We'll get right back! 🎨",
};

/** The event the request form fires once a design request has been accepted: he faces you and celebrates. */
export const DESIGN_REQUEST_SENT = "design:request-submitted";

const DIR = "/mascot/photos/";
const F = { front: "front.png", q45: "spin2.png", right: "side-right.png", backR: "spin4.png", back: "back.png", backL: "spin6.png", left: "side-left.png" };
const RATIO = 168 / 400; // every frame's width / height (one common box)
/** In the profile frames (share of height / width): the hips, where the legs are cut (the body piece, drawn on top down to UPPER_END_Y, keeps the hanging hand and hides the seam), the leg's pivot. */
const HIP_Y = 0.5;
const LEG_CUT_Y = 0.56;
const UPPER_END_Y = 0.64;
const PIVOT_X = { right: 0.45, left: 0.55 };
const LEG_LENGTH = 0.46; // hip to sole, share of height
/** The knee (each leg bends there too): the thigh ends just below it, the shin starts just above it, so the joint never opens. */
const KNEE = { y: 0.74, x: { right: 0.42, left: 0.58 } };
const THIGH_END_Y = 0.79;
const SHIN_CUT_Y = 0.71;
/**
 * The near arm on each profile photo (x%, y%): the upper arm (turning at the shoulder) and the forearm with the hand (turning again at the
 * elbow). The photo's own arm, left in place under it, reads as the far arm.
 */
const NEAR_ARM = {
  right: {
    shoulder: "40% 27%", elbow: "42% 44%",
    upper: "32% 30%, 50% 30%, 49% 40%, 49% 46%, 36% 46%, 33% 36%",
    fore: "35% 42%, 49% 42%, 51% 48%, 57% 52%, 60% 56%, 58% 61%, 52% 63%, 45% 62%, 42% 57%, 40% 50%, 36% 46%",
  },
  left: {
    shoulder: "60% 27%", elbow: "58% 44%",
    upper: "50% 30%, 68% 30%, 67% 36%, 64% 46%, 51% 46%, 51% 40%",
    fore: "51% 42%, 65% 42%, 64% 46%, 60% 50%, 58% 53%, 57% 58%, 54% 62%, 48% 63%, 43% 61%, 41% 57%, 43% 53%, 49% 49%",
  },
};
/**
 * The waving arm on the front photo: his right arm (on the viewer's left) hangs clear of his body from the sleeve down, so it can be cut
 * out and raised; the body keeps the sleeve, and the gap left beside the torso is background. It turns at the sleeve's end.
 */
const WAVE_ARM = {
  shoulder: "19% 35.5%",
  arm: "12% 35.5%, 27% 35.5%, 24% 40%, 17% 47%, 15% 55%, 15% 62%, 6% 63%, 0% 59%, 1% 48%, 6% 40%",
  body: "0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 64%, 16% 64%, 17% 55%, 20% 46%, 26% 39%, 27% 35.5%, 0% 35.5%",
};

export const MISSING = [
  "sitting cross-legged, facing front (2–4 frames with breathing)",
  "standing up from sitting (6–8 frames) and sitting down (the same, reversed)",
  "walk cycle facing right, 8 key poses + in-betweens (heel contact, weight acceptance, passing, push-off, both sides), arms swinging",
  "walk cycle facing left (the same, not mirrored: his face is not symmetrical)",
  "315° (front-left three-quarter) for turning from the left profile to the front",
  "waving front (4–6 frames: hand up, wrist side to side, hand down) and a smile",
  "blink (2 frames) and mouth shapes for the greeting, all at the same camera, framing and light as the turnaround photos",
];

type View =
  | { kind: "frame"; src: string; mirror?: boolean; breathe?: boolean; tilt?: boolean; hop?: boolean; happy?: boolean; /** Front only: hand up, waving / coming down. */ wave?: "up" | "down" }
  | { kind: "walk"; side: "right" | "left" };

type StateName =
  | "IDLE_SITTING_FRONT" | "STAND_UP_FRONT" | "TURN_FRONT_TO_RIGHT" | "WALK_RIGHT_PROFILE" | "STOP_RIGHT" | "TURN_RIGHT_TO_FRONT"
  | "NOTICE_USER" | "WAVE_FRONT" | "LOWER_HAND" | "TURN_FRONT_TO_RIGHT_AGAIN" | "WALK_RIGHT_TO_EDGE" | "TURN_RIGHT_TO_LEFT"
  | "WALK_LEFT_PROFILE" | "STOP_LEFT" | "TURN_LEFT_TO_FRONT" | "SIT_DOWN_FRONT" | "REST_SITTING_FRONT"
  | "CELEBRATE_TURN_IN" | "CELEBRATE" | "CELEBRATE_TURN_OUT";

type Facing = "front" | "right" | "left";
type Ctx = {
  greeted: boolean; start: number; mid: number; edge: number;
  /** While celebrating: what he was doing (and how far into it), to carry on afterwards. */
  resume: { state: StateName; facing: Facing; elapsed: number } | null;
};
type State = {
  /** What he shows: a fixed view, or frames spread over the state's time (a turn). */
  view: (progress: number, c: Ctx) => View;
  /** How long it lasts (ms) — or, for a walk, where it ends (x) and which way. */
  ms?: (c: Ctx) => number;
  walkTo?: (c: Ctx) => number;
  next: (c: Ctx) => StateName;
  onEnter?: (c: Ctx, say: (t: string, ms: number) => void) => void;
};

const frameAt = (list: View[], p: number) => list[Math.min(list.length - 1, Math.floor(p * list.length))];
const fr = (f: string, extra: Partial<Extract<View, { kind: "frame" }>> = {}): View => ({ kind: "frame", src: f, ...extra });
const rest = () => MASCOT_CONFIG.restMs[0] + Math.random() * (MASCOT_CONFIG.restMs[1] - MASCOT_CONFIG.restMs[0]);

const STATES: Record<StateName, State> = {
  IDLE_SITTING_FRONT: { view: () => fr(F.front, { breathe: true, tilt: true }), ms: () => MASCOT_CONFIG.sitMs, next: () => "STAND_UP_FRONT" },
  STAND_UP_FRONT: { view: () => fr(F.front, { breathe: true }), ms: () => MASCOT_CONFIG.standUpMs, next: () => "TURN_FRONT_TO_RIGHT" },
  TURN_FRONT_TO_RIGHT: { view: (p) => frameAt([fr(F.front), fr(F.q45), fr(F.right)], p), ms: () => MASCOT_CONFIG.turn90Ms, next: () => "WALK_RIGHT_PROFILE" },
  // The first walk right stops halfway to greet (once a visit); later ones go straight to the edge.
  WALK_RIGHT_PROFILE: { view: () => ({ kind: "walk", side: "right" }), walkTo: (c) => (c.greeted ? c.edge : c.mid), next: (c) => (c.greeted ? "TURN_RIGHT_TO_LEFT" : "STOP_RIGHT") },
  STOP_RIGHT: { view: () => fr(F.right), ms: () => MASCOT_CONFIG.stopMs, next: () => "TURN_RIGHT_TO_FRONT" },
  TURN_RIGHT_TO_FRONT: { view: (p) => frameAt([fr(F.right), fr(F.q45), fr(F.front)], p), ms: () => MASCOT_CONFIG.turn90Ms, next: () => "NOTICE_USER" },
  NOTICE_USER: { view: () => fr(F.front, { tilt: true }), ms: () => MASCOT_CONFIG.noticeMs, next: () => "WAVE_FRONT" },
  WAVE_FRONT: {
    view: () => fr(F.front, { tilt: true, breathe: true, wave: "up" }),
    ms: () => MASCOT_CONFIG.greetMs,
    next: () => "LOWER_HAND",
    onEnter: (c, say) => {
      c.greeted = true;
      say(MASCOT_CONFIG.greeting, MASCOT_CONFIG.greetMs);
    },
  },
  LOWER_HAND: { view: () => fr(F.front, { wave: "down" }), ms: () => MASCOT_CONFIG.lowerHandMs, next: () => "TURN_FRONT_TO_RIGHT_AGAIN" },
  TURN_FRONT_TO_RIGHT_AGAIN: { view: (p) => frameAt([fr(F.front), fr(F.q45), fr(F.right)], p), ms: () => MASCOT_CONFIG.turn90Ms, next: () => "WALK_RIGHT_TO_EDGE" },
  WALK_RIGHT_TO_EDGE: { view: () => ({ kind: "walk", side: "right" }), walkTo: (c) => c.edge, next: () => "TURN_RIGHT_TO_LEFT" },
  // The turnaround: away from the visitor, round through the back, with a little hop.
  TURN_RIGHT_TO_LEFT: {
    view: (p) => frameAt([fr(F.right), fr(F.backR, { hop: true }), fr(F.back, { hop: true }), fr(F.backL, { hop: true }), fr(F.left)], p),
    ms: () => MASCOT_CONFIG.turnaroundMs,
    next: () => "WALK_LEFT_PROFILE",
  },
  WALK_LEFT_PROFILE: { view: () => ({ kind: "walk", side: "left" }), walkTo: (c) => c.start, next: () => "STOP_LEFT" },
  STOP_LEFT: { view: () => fr(F.left), ms: () => MASCOT_CONFIG.stopMs, next: () => "TURN_LEFT_TO_FRONT" },
  TURN_LEFT_TO_FRONT: { view: (p) => frameAt([fr(F.left), fr(F.q45, { mirror: true }), fr(F.front)], p), ms: () => MASCOT_CONFIG.turn90Ms, next: () => "SIT_DOWN_FRONT" },
  SIT_DOWN_FRONT: { view: () => fr(F.front, { breathe: true }), ms: () => MASCOT_CONFIG.sitDownMs, next: () => "REST_SITTING_FRONT" },
  REST_SITTING_FRONT: { view: () => fr(F.front, { breathe: true, tilt: true }), ms: () => rest(), next: () => "STAND_UP_FRONT" },
  // A request was sent: he turns to face you (if he was in profile), bounces happily with the bubble, turns back and carries on.
  CELEBRATE_TURN_IN: {
    view: (p, c) => frameAt(turnToFront(c.resume?.facing ?? "front"), p),
    ms: (c) => (c.resume?.facing === "front" ? 0 : MASCOT_CONFIG.turn90Ms),
    next: () => "CELEBRATE",
  },
  CELEBRATE: {
    view: () => fr(F.front, { happy: true, wave: "up" }),
    ms: () => MASCOT_CONFIG.celebrateMs,
    next: () => "CELEBRATE_TURN_OUT",
    onEnter: (_c, say) => say(MASCOT_CONFIG.celebration, MASCOT_CONFIG.celebrateMs),
  },
  CELEBRATE_TURN_OUT: {
    view: (p, c) => frameAt([...turnToFront(c.resume?.facing ?? "front")].reverse(), p),
    ms: (c) => (c.resume?.facing === "front" ? 0 : MASCOT_CONFIG.turn90Ms),
    next: (c) => c.resume?.state ?? "IDLE_SITTING_FRONT",
  },
};

/** The frames from a facing round to the front (a quarter turn through the 45° photo; mirrored for the left side). */
function turnToFront(f: Facing): View[] {
  if (f === "right") return [fr(F.right), fr(F.q45), fr(F.front)];
  if (f === "left") return [fr(F.left), fr(F.q45, { mirror: true }), fr(F.front)];
  return [fr(F.front)];
}
/** Which way he faces in a view. */
const facingOf = (v: View): Facing =>
  v.kind === "walk" ? v.side : v.src === F.right || (v.src === F.backR) ? "right" : v.src === F.left || v.src === F.backL ? "left" : "front";
const celebrating = (n: StateName) => n.startsWith("CELEBRATE");

const ALL_FRAMES = Object.values(F);

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
const useMounted = () => useSyncExternalStore(() => () => {}, () => true, () => false);

/** The page's first card below the heading (the "What do you need?" container): what he stands on. */
function findCard(): HTMLElement | null {
  const main = document.querySelector("main") ?? document.body;
  const h1 = main.querySelector("h1")?.getBoundingClientRect();
  for (const el of main.querySelectorAll<HTMLElement>("section, .rounded-xl, .rounded-lg, .bg-white, [class*='card']")) {
    if (el.closest("aside, nav, header")) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 240 && r.height >= 40 && (!h1 || r.top >= h1.bottom - 1)) return el;
  }
  return null;
}

/** Where the heading and its description end on the right (page px), so he never covers them. */
function headingEnd(): number {
  const main = document.querySelector("main") ?? document.body;
  const h1 = main.querySelector("h1");
  if (!h1) return 0;
  let right = 0;
  for (const el of [h1, h1.nextElementSibling, h1.parentElement?.querySelector("p")]) {
    if (!(el instanceof HTMLElement)) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    right = Math.max(right, range.getBoundingClientRect().right);
  }
  return right + window.scrollX;
}

export function DesignerMascot({ enabled = true }: { enabled?: boolean }) {
  const off = !enabled || process.env.NEXT_PUBLIC_DESIGN_MASCOT === "off";
  const mounted = useMounted();
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const layer = useRef<HTMLDivElement>(null);
  const nearLeg = useRef<HTMLDivElement>(null);
  const farLeg = useRef<HTMLDivElement>(null);
  const nearShin = useRef<HTMLDivElement>(null);
  const farShin = useRef<HTMLDivElement>(null);
  const nearArm = useRef<HTMLDivElement>(null);
  const nearFore = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(fr(F.front, { breathe: true, tilt: true }));
  const [bubble, setBubble] = useState<{ text: string; on: boolean }>({ text: "", on: false });

  // Preload every frame, and say once which pictures would complete him.
  useEffect(() => {
    if (off) return;
    for (const f of ALL_FRAMES) {
      const img = new window.Image();
      img.src = DIR + f;
    }
    console.info(`[DesignerMascot] Pictures still needed for full realism:\n- ${MISSING.join("\n- ")}`);
  }, [off]);

  useEffect(() => {
    if (off || !mounted) return;
    const el = layer.current;
    if (!el) return;
    const H = MASCOT_CONFIG.heightPx;
    const W = H * RATIO;
    const ctx: Ctx = { greeted: false, start: 0, mid: 0, edge: 0, resume: null };
    let state: StateName = "IDLE_SITTING_FRONT";
    let elapsed = 0;
    let stateMs = MASCOT_CONFIG.sitMs;
    let x = Number.NaN;
    let walked = 0;
    let raf = 0;
    let last = 0;
    let visible = true;
    let lastViewKey = "";
    let bubbleTimer: ReturnType<typeof setTimeout> | null = null;
    let stationary = false;
    let card = findCard();

    const say = (text: string, ms: number) => {
      if (bubbleTimer) clearTimeout(bubbleTimer);
      setBubble({ text, on: true });
      bubbleTimer = setTimeout(() => setBubble((b) => ({ ...b, on: false })), ms);
    };
    const show = (v: View) => {
      const key = JSON.stringify(v);
      if (key !== lastViewKey) {
        lastViewKey = key;
        setView(v);
      }
    };
    /** The start (beside the heading), the middle and the right edge, from the card and the heading as they are now. */
    const measure = () => {
      card = card?.isConnected ? card : findCard();
      if (!card) return null;
      const r = card.getBoundingClientRect();
      const left = r.left + window.scrollX;
      const right = r.right + window.scrollX;
      ctx.start = Math.max(left + 12, Math.min(headingEnd() + 24, right - W - 12));
      ctx.edge = right - W - 16;
      ctx.mid = (ctx.start + ctx.edge) / 2;
      stationary = still || ctx.edge - ctx.start < MASCOT_CONFIG.minWalkPx;
      return { groundY: r.top + window.scrollY };
    };
    /** Into a state; `resumeAt` carries on an interrupted one from where it was (without starting it again). */
    const enter = (name: StateName, resumeAt?: number) => {
      // Back from celebrating: into what he was doing, as far into it as he had got.
      if (state === "CELEBRATE_TURN_OUT" && name === ctx.resume?.state && resumeAt === undefined) {
        const r = ctx.resume;
        ctx.resume = null;
        return enter(r.state, r.elapsed);
      }
      state = name;
      elapsed = resumeAt ?? 0;
      walked = 0;
      const s = STATES[name];
      stateMs = s.ms?.(ctx) ?? 0;
      if (resumeAt === undefined) s.onEnter?.(ctx, say);
    };

    const tick = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const m = measure();
      if (!m) {
        raf = requestAnimationFrame(tick);
        return;
      }
      if (Number.isNaN(x)) x = ctx.start;
      if (stationary && !celebrating(state)) {
        // Not enough room (or reduced motion): standing beside the heading, breathing.
        x = ctx.start;
        show(fr(F.front, { breathe: !still }));
      } else {
        const s = STATES[state];
        elapsed += dt * 1000;
        if (s.walkTo) {
          const target = s.walkTo(ctx);
          const step = MASCOT_CONFIG.speedPxPerS * dt;
          const d = target - x;
          if (Math.abs(d) <= step) {
            x = target;
            enter(s.next(ctx));
          } else {
            x += Math.sign(d) * step;
            walked += step;
          }
          show(s.view(0, ctx));
        } else {
          const p = stateMs ? Math.min(1, elapsed / stateMs) : 1;
          show(s.view(p, ctx));
          if (elapsed >= stateMs) enter(s.next(ctx));
        }
      }
      // Legs: swing from the hip in step with the ground covered (one stride = two steps), so the feet do not slide.
      const v = STATES[state].view(0, ctx);
      if (v.kind === "walk" && !stationary) {
        const stride = 2 * 2 * LEG_LENGTH * H * Math.sin((MASCOT_CONFIG.legSwingDeg * Math.PI) / 180);
        const phase = (walked / stride) * Math.PI * 2;
        const a = MASCOT_CONFIG.legSwingDeg * Math.sin(phase);
        const fwd = v.side === "right" ? -1 : 1; // a forward swing turns the leg toward where he faces
        // While a leg swings forward (its angle rising) its knee bends, the foot trailing; in stance the leg is straight.
        const kNear = MASCOT_CONFIG.kneeBendDeg * Math.max(0, Math.cos(phase));
        const kFar = MASCOT_CONFIG.kneeBendDeg * Math.max(0, -Math.cos(phase));
        if (nearLeg.current) nearLeg.current.style.transform = `rotate(${fwd * a}deg)`;
        if (farLeg.current) farLeg.current.style.transform = `rotate(${-fwd * a}deg)`;
        if (nearShin.current) nearShin.current.style.transform = `rotate(${-fwd * kNear}deg)`;
        if (farShin.current) farShin.current.style.transform = `rotate(${-fwd * kFar}deg)`;
        // The near arm swings against the near leg (back as the leg goes forward); its forearm bends forward as it swings forward.
        const armA = (a / MASCOT_CONFIG.legSwingDeg) * MASCOT_CONFIG.armSwingDeg;
        if (nearArm.current) nearArm.current.style.transform = `rotate(${-fwd * armA}deg)`;
        const armForward = Math.max(0, -a / MASCOT_CONFIG.legSwingDeg);
        if (nearFore.current) nearFore.current.style.transform = `rotate(${fwd * MASCOT_CONFIG.elbowBendDeg * armForward}deg)`;
        // The body is lowest as the legs pass each other wide apart, highest as they pass: twice a stride.
        if (bodyRef.current) bodyRef.current.style.transform = `translateY(${(-2 * Math.abs(Math.cos(phase))).toFixed(2)}px)`;
      } else if (bodyRef.current) {
        bodyRef.current.style.transform = "";
      }
      el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(m.groundY - H + 2)}px, 0)`;
      if (!still || celebrating(state)) raf = requestAnimationFrame(tick);
    };

    const run = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (!document.hidden && visible) raf = requestAnimationFrame(tick);
    };
    const onVisibility = () => run();
    // Off screen: no frames drawn.
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      run();
    });
    const watch = () => {
      card = findCard();
      if (card) io.observe(card);
    };
    watch();
    const again = () => (still ? tick(performance.now()) : run());
    // A request was sent: whatever he is doing, he faces you and celebrates, then carries on.
    const onSent = () => {
      if (celebrating(state)) return;
      const p = stateMs ? Math.min(1, elapsed / stateMs) : 0;
      ctx.resume = { state, facing: facingOf(STATES[state].view(p, ctx)), elapsed };
      enter("CELEBRATE_TURN_IN");
      run();
    };
    window.addEventListener(DESIGN_REQUEST_SENT, onSent);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("resize", again);
    run();
    if (still) raf = requestAnimationFrame(tick); // placed once (then on resize)
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener(DESIGN_REQUEST_SENT, onSent);
      if (bubbleTimer) clearTimeout(bubbleTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", again);
    };
  }, [off, mounted, still]);

  if (off || !mounted) return null;
  const H = MASCOT_CONFIG.heightPx;
  const W = H * RATIO;
  const img = (src: string, extra: React.CSSProperties = {}) => (
    // eslint-disable-next-line @next/next/no-img-element -- frames swap several times a second (all preloaded)
    <img src={DIR + src} alt="" draggable={false} className={styles.img} style={{ width: W, height: H, ...extra }} />
  );

  const sideFrame = view.kind === "walk" && view.side === "left" ? F.left : F.right;
  return createPortal(
    <div ref={layer} className={styles.layer} style={{ width: W, height: H }} aria-hidden>
      <span className={`${styles.shadow} ${view.kind === "walk" ? styles.shadowWalk : ""}`} />
      {view.kind === "frame" ? (
        <div className={`${styles.pose} ${view.breathe ? styles.breathe : ""} ${view.tilt ? styles.tilt : ""} ${view.hop ? styles.hop : ""} ${view.happy ? styles.happy : ""}`}>
          {view.wave && view.src === F.front ? (
            <>
              {/* the body without the waving arm, then the arm itself, raised from the shoulder */}
              <div className={styles.piece} style={{ clipPath: `polygon(${WAVE_ARM.body})` }}>{img(F.front)}</div>
              <div className={`${styles.piece} ${view.wave === "up" ? styles.waving : styles.lowering}`} style={{ clipPath: `polygon(${WAVE_ARM.arm})`, transformOrigin: WAVE_ARM.shoulder }}>
                {img(F.front)}
              </div>
            </>
          ) : (
            img(view.src, view.mirror ? { transform: "scaleX(-1)" } : {})
          )}
        </div>
      ) : (
        <div ref={bodyRef} className={styles.pose}>
          {/*
            All the same profile photo, each piece showing one part: the far leg (shaded, behind), the near leg, the body over the
            hips (with the photo's own arm, which reads as the far arm), and the near arm on top. Each leg turns at the hip and its shin
            again at the knee; the arm turns at the shoulder.
          */}
          {([[farLeg, farShin, true], [nearLeg, nearShin, false]] as const).map(([leg, shin, far]) => (
            <div key={far ? "far" : "near"} ref={leg} className={`${styles.piece} ${far ? styles.far : ""}`} style={{ transformOrigin: `${PIVOT_X[view.side] * 100}% ${HIP_Y * 100}%` }}>
              <div className={styles.piece} style={{ clipPath: `inset(${LEG_CUT_Y * 100}% 0 ${(1 - THIGH_END_Y) * 100}% 0)` }}>{img(sideFrame)}</div>
              <div ref={shin} className={styles.piece} style={{ clipPath: `inset(${SHIN_CUT_Y * 100}% 0 0 0)`, transformOrigin: `${KNEE.x[view.side] * 100}% ${KNEE.y * 100}%` }}>
                {img(sideFrame)}
              </div>
            </div>
          ))}
          <div className={styles.piece} style={{ clipPath: `inset(0 0 ${(1 - UPPER_END_Y) * 100}% 0)` }}>{img(sideFrame)}</div>
          <div ref={nearArm} className={styles.piece} style={{ transformOrigin: NEAR_ARM[view.side].shoulder }}>
            <div className={styles.piece} style={{ clipPath: `polygon(${NEAR_ARM[view.side].upper})` }}>{img(sideFrame)}</div>
            <div ref={nearFore} className={styles.piece} style={{ clipPath: `polygon(${NEAR_ARM[view.side].fore})`, transformOrigin: NEAR_ARM[view.side].elbow }}>
              {img(sideFrame)}
            </div>
          </div>
        </div>
      )}
      <span role="status" className={`${styles.bubble} ${bubble.on ? styles.bubbleOn : ""}`}>{bubble.text}</span>
    </div>,
    document.body,
  );
}
