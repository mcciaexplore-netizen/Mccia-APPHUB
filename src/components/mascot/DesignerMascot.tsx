"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
  heightPx: 130, // standing height on desktop: big enough for his face to read at a natural head size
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
  armSwingDeg: 14, // the near arm, from the shoulder, against the near leg (gentle: it mostly keeps covering its place on the body)
  elbowBendDeg: 16, // the forearm bends forward as the arm swings forward
  greeting: "Hi! Aagaye aap?",
  celebrateMs: 3000,
  celebration: "We'll get right back! 🎨",
};

/** The event the request form fires once a design request has been accepted: he faces you and celebrates. */
export const DESIGN_REQUEST_SENT = "design:request-submitted";

const DIR = "/mascot/photos/";
const RIG = "/mascot/rig/"; // the profile and front photos with the arm separated (scripts/prepare-mascot-rig.mjs)
const F = { front: "front.webp", q45: "spin2.webp", right: "side-right.webp", backR: "spin4.webp", back: "back.webp", backL: "spin6.webp", left: "side-left.webp" };
const RATIO = 337 / 800; // every frame's width / height (one common box; 800px tall, so he stays sharp even zoomed in)
/**
 * Walking, in each profile: the body (the photo without its near arm) gives the torso and both legs; the arm picture gives the near arm
 * and, shaded behind the body, the far arm. So there are exactly two arms and two legs. Shares of the frame's height / width:
 * the body is drawn down to just below the shirt's hem, the legs start at the hips and turn there.
 */
const HIP_Y = 0.5;
const LEG_CUT_Y = 0.5;
const UPPER_END_Y = 0.535;
const PIVOT_X = { right: 0.45, left: 0.55 };
const LEG_LENGTH = 0.46; // hip to sole, share of height
/** The knee (each leg bends there too): the thigh ends just below it, the shin starts just above it, so the joint never opens. */
const KNEE = { y: 0.74, x: { right: 0.42, left: 0.58 } };
const THIGH_END_Y = 0.79;
const SHIN_CUT_Y = 0.71;
/** The arm picture's joints: it turns at the shoulder, and the forearm with the hand turns again at the elbow (cut across at ~44%). */
const ARM_JOINTS = { right: { shoulder: "40% 28%", elbow: "42% 44%" }, left: { shoulder: "60% 28%", elbow: "58% 44%" } };
const UPPER_ARM_END = 0.465;
const FOREARM_START = 0.42;
/**
 * The waving arm on the front photo (his right, on the viewer's left), as a real wave: the upper arm lifts out to the side from the
 * shoulder (the sleeve's end), the forearm stands up from the elbow, and the hand waves to and fro there (mascot.module.css). Measured on
 * the arm picture: the elbow is at 10.5% across, 44% down; the upper arm is cut just below it, the forearm just above.
 */
const WAVE_SHOULDER = "19% 35.5%";
const WAVE_ELBOW = "10.5% 44%";
const WAVE_UPPER_END = 0.455;
const WAVE_FORE_START = 0.425;
/**
 * His face, a little larger than the photo's (the frame is small): the head (hair to chin, above the collar) is drawn again over itself,
 * scaled from the neck. Where the neck is, per frame (x%), and how much larger.
 */
const HEAD_SCALE = 1.2; // a little larger than life, still a natural head on a natural neck
const HEAD_CUT_Y = 0.195;
/** The enlarged head fades out over its last stretch, into his own neck below it: no hard edge, no block on his shoulders. */
const HEAD_FADE_FROM = 0.15;
/** How long one photo takes to give way to the next in a turn (ms). */
const FADE_MS = 150;
// Measured on the frames (the middle of the neck, 19% down, just above where the shoulders widen).
const NECK_X: Record<string, number> = { [F.front]: 48.5, [F.q45]: 47, [F.right]: 44.5, [F.backR]: 44.5, [F.back]: 50, [F.backL]: 53.5, [F.left]: 52.5 };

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
/** The hub's sticky top bar, and the smallest he is drawn when the space above the card is tight. */
const TOP_BAR_PX = 64;
const MIN_HEIGHT_PX = 70;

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

/** Where the heading and its description end on the right (in the window), so he never covers them. */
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
  return right;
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
  const farArm = useRef<HTMLDivElement>(null);
  const farFore = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(fr(F.front, { breathe: true, tilt: true }));
  /** The photo just left behind in a turn, kept solid under the new one while it fades in (so a turn flows instead of jumping). */
  const [fading, setFading] = useState<Extract<View, { kind: "frame" }> | null>(null);
  const [bubble, setBubble] = useState<{ text: string; on: boolean }>({ text: "", on: false });
  /** Too near the top bar for a bubble above his head: it goes beside his head instead. */
  const [bubbleBeside, setBubbleBeside] = useState(false);
  /** His height: as tall as the config says, but never taller than the space between the top bar and the card (fitted in measure). */
  const [height, setHeight] = useState<number>(MASCOT_CONFIG.heightPx);

  // Preload every frame, and say once which pictures would complete him.
  useEffect(() => {
    if (off) return;
    for (const src of [...ALL_FRAMES.map((f) => DIR + f), ...["side-right", "side-left", "front"].flatMap((n) => [`${RIG}${n}-body.webp`, `${RIG}${n}-arm.webp`])]) {
      const img = new window.Image();
      img.src = src;
    }
    console.info(`[DesignerMascot] Pictures still needed for full realism:\n- ${MISSING.join("\n- ")}`);
  }, [off]);

  useEffect(() => {
    if (off || !mounted) return;
    const el = layer.current;
    if (!el) return;
    let H: number = MASCOT_CONFIG.heightPx;
    let W = H * RATIO;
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
    let lastView: View | null = null;
    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    let beside = false;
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
        // From one photo to another (a turn): the old one fades out under the new one.
        const prev = lastView;
        if (prev?.kind === "frame" && v.kind === "frame" && !prev.wave && !v.wave && (prev.src !== v.src || !!prev.mirror !== !!v.mirror)) {
          if (fadeTimer) clearTimeout(fadeTimer);
          setFading(prev);
          fadeTimer = setTimeout(() => setFading(null), FADE_MS + 20);
        }
        lastView = v;
        setView(v);
      }
    };
    /**
     * He lives inside the page (the layer is positioned in the request page's own box, which scrolls with everything else), so all
     * positions are measured from that box: the start (beside the heading), the middle, the right edge and the card's top edge.
     */
    const measure = () => {
      card = card?.isConnected ? card : findCard();
      const host = el.offsetParent as HTMLElement | null;
      if (!card || !host) return null;
      const h = host.getBoundingClientRect();
      const r = card.getBoundingClientRect();
      // Fit him into the space above the card on the page (measured on the page, not the screen, so scrolling never resizes him): with
      // his feet on the card, his head stays clear of the top bar.
      const room = r.top + window.scrollY - TOP_BAR_PX - 10;
      const fit = Math.round(Math.max(MIN_HEIGHT_PX, Math.min(MASCOT_CONFIG.heightPx, room)));
      if (fit !== H) {
        H = fit;
        W = H * RATIO;
        setHeight(fit);
      }
      const left = r.left - h.left;
      const right = r.right - h.left;
      ctx.start = Math.max(left + 12, Math.min(headingEnd() - h.left + 24, right - W - 12));
      ctx.edge = right - W - 16;
      ctx.mid = (ctx.start + ctx.edge) / 2;
      stationary = still || ctx.edge - ctx.start < MASCOT_CONFIG.minWalkPx;
      return { groundY: r.top - h.top, hostTop: h.top };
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
      // Walking: legs swing from the hip in step with the ground covered (one stride = two steps), so the feet do not slide; knees bend
      // as a leg swings forward; the arms swing against the legs (near arm against the near leg, far arm against the far leg), the
      // forearm bending forward as its arm swings forward.
      const v = STATES[state].view(0, ctx);
      if (v.kind === "walk" && !stationary) {
        const stride = 2 * 2 * LEG_LENGTH * H * Math.sin((MASCOT_CONFIG.legSwingDeg * Math.PI) / 180);
        const phase = (walked / stride) * Math.PI * 2;
        const a = MASCOT_CONFIG.legSwingDeg * Math.sin(phase);
        const fwd = v.side === "right" ? -1 : 1; // a forward swing turns a limb toward where he faces
        const kNear = MASCOT_CONFIG.kneeBendDeg * Math.max(0, Math.cos(phase));
        const kFar = MASCOT_CONFIG.kneeBendDeg * Math.max(0, -Math.cos(phase));
        const set = (ref: React.RefObject<HTMLDivElement | null>, deg: number) => {
          if (ref.current) ref.current.style.transform = `rotate(${deg.toFixed(2)}deg)`;
        };
        set(nearLeg, fwd * a);
        set(farLeg, -fwd * a);
        set(nearShin, -fwd * kNear);
        set(farShin, -fwd * kFar);
        const armA = (a / MASCOT_CONFIG.legSwingDeg) * MASCOT_CONFIG.armSwingDeg; // > 0: near arm back, far arm forward
        set(nearArm, -fwd * armA);
        set(farArm, fwd * armA);
        set(nearFore, fwd * MASCOT_CONFIG.elbowBendDeg * Math.max(0, -a / MASCOT_CONFIG.legSwingDeg));
        set(farFore, fwd * MASCOT_CONFIG.elbowBendDeg * Math.max(0, a / MASCOT_CONFIG.legSwingDeg));
        // The body is lowest as the legs are wide apart, highest as they pass: twice a stride.
        if (bodyRef.current) bodyRef.current.style.transform = `translateY(${(-2 * Math.abs(Math.cos(phase))).toFixed(2)}px)`;
      } else if (bodyRef.current) {
        bodyRef.current.style.transform = "";
      }
      const top = m.groundY - H + 2;
      // Sub-pixel: at 55px a second he moves under a pixel a frame; rounding would make him step in little jumps instead of gliding.
      el.style.transform = `translate3d(${x.toFixed(2)}px, ${top.toFixed(2)}px, 0)`;
      // A bubble needs ~60px above his head; nearer the top bar (64px) than that, it goes beside him, and never higher than just under
      // the top bar (when the page is scrolled so far that his head is under it, the bubble moves down beside his body).
      const screenTop = m.hostTop + top;
      const b = screenTop < TOP_BAR_PX + 64;
      if (b !== beside) {
        beside = b;
        setBubbleBeside(b);
      }
      el.style.setProperty("--bubble-top", `${Math.round(Math.min(H - 34, Math.max(4, TOP_BAR_PX + 8 - screenTop)))}px`);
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
    if (card) io.observe(card);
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
    // Reduced motion: placed now, and again on scroll (for the bubble's side) and resize.
    if (still) window.addEventListener("scroll", again, { passive: true });
    run();
    if (still) raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener(DESIGN_REQUEST_SENT, onSent);
      if (bubbleTimer) clearTimeout(bubbleTimer);
      if (fadeTimer) clearTimeout(fadeTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", again);
      window.removeEventListener("scroll", again);
    };
  }, [off, mounted, still]);

  if (off || !mounted) return null;
  const H = height;
  const W = H * RATIO;
  const img = (src: string, extra: React.CSSProperties = {}) => (
    // eslint-disable-next-line @next/next/no-img-element -- frames swap several times a second (all preloaded)
    <img src={src} alt="" draggable={false} className={styles.img} style={{ width: W, height: H, ...extra }} />
  );
  /** His head again, over itself, a little larger (scaled from the neck): the face reads better at this size. */
  const head = (src: string, frame: string, mirror = false) => (
    <div
      className={styles.piece}
      style={{
        clipPath: `inset(0 0 ${(1 - HEAD_CUT_Y) * 100}% 0)`,
        maskImage: `linear-gradient(to bottom, #000 ${HEAD_FADE_FROM * 100}%, transparent ${HEAD_CUT_Y * 100}%)`,
        WebkitMaskImage: `linear-gradient(to bottom, #000 ${HEAD_FADE_FROM * 100}%, transparent ${HEAD_CUT_Y * 100}%)`,
        transformOrigin: `${mirror ? 100 - NECK_X[frame] : NECK_X[frame]}% ${HEAD_CUT_Y * 100}%`,
        transform: `scale(${HEAD_SCALE})`,
      }}
    >
      {img(src, mirror ? { transform: "scaleX(-1)" } : {})}
    </div>
  );

  /** One photo pose (standing, turning, greeting), with its larger head; the wave uses the body and the raised arm separately. */
  const framePose = (v: Extract<View, { kind: "frame" }>) => (
    <div className={`${styles.pose} ${v.breathe ? styles.breathe : ""} ${v.tilt ? styles.tilt : ""} ${v.hop ? styles.hop : ""} ${v.happy ? styles.happy : ""}`}>
      {v.wave && v.src === F.front ? (
        <>
          {/* the body without its right arm, the arm raised from the shoulder, the head */}
          {img(`${RIG}front-body.webp`)}
          <div className={`${styles.piece} ${v.wave === "up" ? styles.waving : styles.lowering}`} style={{ transformOrigin: WAVE_SHOULDER }}>
            <div className={styles.piece} style={{ clipPath: `inset(0 0 ${(1 - WAVE_UPPER_END) * 100}% 0)` }}>{img(`${RIG}front-arm.webp`)}</div>
            <div className={`${styles.piece} ${styles.waveFore}`} style={{ clipPath: `inset(${WAVE_FORE_START * 100}% 0 0 0)`, transformOrigin: WAVE_ELBOW }}>
              {img(`${RIG}front-arm.webp`)}
            </div>
          </div>
          {head(DIR + F.front, F.front)}
        </>
      ) : (
        <>
          {img(DIR + v.src, v.mirror ? { transform: "scaleX(-1)" } : {})}
          {head(DIR + v.src, v.src, v.mirror)}
        </>
      )}
    </div>
  );

  const side = view.kind === "walk" ? view.side : "right";
  const sideFrame = side === "left" ? F.left : F.right;
  const body = `${RIG}side-${side}-body.webp`;
  const arm = `${RIG}side-${side}-arm.webp`;
  const joints = ARM_JOINTS[side];
  /** An arm (the arm picture) turning at the shoulder, its forearm and hand turning again at the elbow. */
  const armRig = (ref: React.RefObject<HTMLDivElement | null>, foreRef: React.RefObject<HTMLDivElement | null>, far: boolean) => (
    <div ref={ref} className={`${styles.piece} ${far ? styles.far : ""}`} style={{ transformOrigin: joints.shoulder }}>
      <div className={styles.piece} style={{ clipPath: `inset(0 0 ${(1 - UPPER_ARM_END) * 100}% 0)` }}>{img(arm)}</div>
      <div ref={foreRef} className={styles.piece} style={{ clipPath: `inset(${FOREARM_START * 100}% 0 0 0)`, transformOrigin: joints.elbow }}>{img(arm)}</div>
    </div>
  );

  return (
    <div ref={layer} className={styles.layer} style={{ width: W, height: H }} aria-hidden>
      <span className={`${styles.shadow} ${view.kind === "walk" ? styles.shadowWalk : ""}`} />
      {view.kind === "frame" ? (
        <>
          {fading && <div className={`${styles.fadeLayer} ${styles.fadeOut}`}>{framePose(fading)}</div>}
          <div key={`${view.src}${view.mirror ? "m" : ""}`} className={`${styles.fadeLayer} ${fading ? styles.fadeIn : ""}`}>{framePose(view)}</div>
        </>
      ) : (
        <div ref={bodyRef} className={styles.pose}>
          {/*
            Back to front: the far arm (shaded, behind the body), the far leg (shaded), the near leg, the body (the photo without its
            near arm) down to the hips, the near arm, and the head. Two arms, two legs; each turns at its own joints.
          */}
          {armRig(farArm, farFore, true)}
          {([[farLeg, farShin, true], [nearLeg, nearShin, false]] as const).map(([leg, shin, far]) => (
            <div key={far ? "far" : "near"} ref={leg} className={`${styles.piece} ${far ? styles.far : ""}`} style={{ transformOrigin: `${PIVOT_X[side] * 100}% ${HIP_Y * 100}%` }}>
              <div className={styles.piece} style={{ clipPath: `inset(${LEG_CUT_Y * 100}% 0 ${(1 - THIGH_END_Y) * 100}% 0)` }}>{img(body)}</div>
              <div ref={shin} className={styles.piece} style={{ clipPath: `inset(${SHIN_CUT_Y * 100}% 0 0 0)`, transformOrigin: `${KNEE.x[side] * 100}% ${KNEE.y * 100}%` }}>
                {img(body)}
              </div>
            </div>
          ))}
          <div className={styles.piece} style={{ clipPath: `inset(0 0 ${(1 - UPPER_END_Y) * 100}% 0)` }}>{img(body)}</div>
          {armRig(nearArm, nearFore, false)}
          {head(body, sideFrame)}
        </div>
      )}
      <span role="status" className={`${styles.bubble} ${bubbleBeside ? styles.bubbleBeside : ""} ${bubble.on ? styles.bubbleOn : ""}`}>{bubble.text}</span>
    </div>
  );
}
