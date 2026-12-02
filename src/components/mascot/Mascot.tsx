"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import styles from "./mascot.module.css";
import photos from "./photos.json";

/**
 * Sourabh Sir, the Design pages' mascot, as a flipbook of real photos (public/mascot/photos/, made by scripts/prepare-mascot-photos.mjs,
 * which also lists them in photos.json). One <img> shows the current frame; a sequence swaps frames a few times a second. The script
 * only moves him (one requestAnimationFrame loop, stopped while the tab is hidden).
 *
 *   0–5 s    "sitting" on the top edge of the page's first card, 60% across the content; "Hii! 👋" after 2 s.
 *   then     walks along that edge at 55px a second between 230px and 140px before the card's right edge, in profile, facing his way.
 *            Every 10–15 s, at random: a WAVE (stops, waves 2 s, "Hii! 👋") or a SPIN (stops, turns round once, ~1 s).
 *   click    stops and grumbles for 2 s.   hover   stops and winks until the pointer leaves.
 *   request  when a design request is sent (the request form fires "design:request-submitted"): celebrates, runs to the middle of the
 *            screen, grows to 180px, "We'll get right back!" for 3 s, then shrinks and walks again.
 *   phones   80px in the bottom-right corner.
 *
 * Sequences are built from the frames' names: sit*, walk* (walk-left* for going left, else mirrored), wave*, happy* / celebrate*, idle /
 * stand / front, and the turn (spin1…spin8, or front / side-right / back / side-left in their places). A sequence with no frames of its
 * own uses the nearest one there is (the front, the profiles, the turn), and the console says which photos would make it better.
 */

const DIR = "/mascot/photos/";
const FRAMES: string[] = photos.frames;
const RATIO = photos.ratio; // the frames' width / height (all frames share one box)
const FALLBACK = "/mascot/sourabh-front.png";

type Anim = "sitting" | "idle" | "walking" | "waving" | "spinning" | "celebrating";
type Sequence = { frames: string[]; fps: number; loop: boolean; /** Mirror the frames when he faces left (they face right). */ mirrorLeft?: boolean };

const num = (f: string) => Number(f.match(/(\d+)/)?.[1] ?? 0);
const named = (...prefixes: string[]) =>
  FRAMES.filter((f) => prefixes.some((p) => new RegExp(`^${p}([-_ ]?\\d+)?\\.(png|webp|jpe?g)$`, "i").test(f) || new RegExp(`^${p}-[a-z0-9-]+\\.(png|webp|jpe?g)$`, "i").test(f)))
    .sort((a, b) => num(a) - num(b) || a.localeCompare(b));
const first = (...names: string[]) => names.find((n) => FRAMES.includes(n));

/** The turn: spin1…spin8, with the angle photos standing in for the ones not there (0° front, 90° right, 180° back, 270° left). */
const TURN = [["spin1.png", "front.png"], ["spin2.png"], ["spin3.png", "side-right.png"], ["spin4.png"], ["spin5.png", "back.png"], ["spin6.png"], ["spin7.png", "side-left.png"], ["spin8.png"]]
  .map((alts) => first(...alts))
  .filter((f): f is string => !!f);
const IDLE = first("idle.png", "stand.png", "front.png");
const one = (f: string | undefined) => (f ? [f] : []);
const or = (...lists: string[][]) => lists.find((l) => l.length) ?? [];

const WALK = named("walk", "step").filter((f) => !/left/i.test(f));
const WALK_LEFT = named("walk-left");
const SEQ: Record<Anim, Sequence> = {
  sitting: { frames: or(named("sit", "sitting"), one(IDLE)), fps: 2, loop: true },
  idle: { frames: or(one(IDLE), one(FRAMES[0])), fps: 2, loop: true },
  walking: { frames: or(WALK, one(first("side-right.png")), one(IDLE)), fps: 6, loop: true, mirrorLeft: true },
  waving: { frames: or(named("wave", "waving"), one(IDLE)), fps: 4, loop: true },
  spinning: { frames: or(TURN, one(IDLE)), fps: 8, loop: true },
  celebrating: { frames: or([...named("happy", "celebrate"), ...named("wave")], TURN, one(IDLE)), fps: 5, loop: true },
};
/** Walking left: its own frames (walk-left*), else the left profile when there is no walking cycle; else the walking frames mirrored. */
const WALK_LEFT_FRAMES = or(WALK_LEFT, WALK.length ? [] : one(first("side-left.png")));

const src = (f: string | undefined) => (f ? `${DIR}${f}` : FALLBACK);

const SIZE = 130;
const PHONE_SIZE = 80;
const BIG_SIZE = 180;
const SIT_MS = 5000;
const GREET_AT_MS = 2000;
const GREET_MS = 2500;
const SAY_MS = 2000;
const WAVE_MS = 2000;
const SPIN_MS = 1000;
const CELEBRATE_MS = 3000;
const WALK_SPEED = 55;
const RUN_SPEED = 150;
const TURN_PAUSE_MS = 300;
const TOP_MIN = 60;
/** How far above the card's top edge his top is: "sitting" (legs cross into the card) and walking (feet on the edge). */
const SIT_ABOVE = 76;
const WALK_ABOVE = 119;

const CLICK_LINES = ["Mujhe disturb mat karo! 😤", "Busy hoon main! 💼", "Kya chahiye? 🤔"];
const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];

/** The event the request form fires once a request has been accepted. */
export const DESIGN_REQUEST_SENT = "design:request-submitted";

type Bubble = { text: string; big?: boolean };
type Mode = "sit" | "walk" | "pause" | "say" | "wave" | "spin" | "run" | "celebrate" | "return";

/** A media query, followed live (false on the server). */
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

/** The first white card of the page's content (not the sidebar): its top edge and right edge. Without one: 200px down, a guess at the right. */
function cardBox(): { top: number; right: number } {
  const main = document.querySelector("main") ?? document.body;
  const h1 = main.querySelector("h1")?.getBoundingClientRect();
  for (const el of main.querySelectorAll<HTMLElement>("section, .rounded-xl, .rounded-lg, .bg-white, [class*='card']")) {
    if (el.closest("aside, nav, header")) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 240 && r.height >= 40 && (!h1 || r.top >= h1.bottom - 1)) return { top: r.top, right: r.right };
  }
  const box = main.querySelector<HTMLElement>("[class*='max-w']")?.getBoundingClientRect();
  return { top: 200, right: box && box.width >= 240 ? box.right : window.innerWidth - 300 };
}

/** Where he may walk (his left side): from just past the sidebar to 140px before the cards' right edge. */
const LEFT_BOUND = 230;
const walkBounds = (right: number) => ({ lo: LEFT_BOUND, hi: Math.max(LEFT_BOUND, right - 140) });

/** The content area (right of the sidebar). */
function contentBox(): { left: number; width: number } {
  const slots = document.querySelectorAll<HTMLElement>(".page-slot");
  const r = (slots[slots.length - 1] ?? document.body).getBoundingClientRect();
  return { left: r.left, width: r.width || window.innerWidth };
}

const ANIM_OF: Record<Mode, Anim> = {
  sit: "sitting", walk: "walking", pause: "idle", say: "idle", wave: "waving", spin: "spinning", run: "celebrating", celebrate: "celebrating", return: "walking",
};

export function Mascot() {
  const layer = useRef<HTMLDivElement>(null);
  const phone = useMedia("(max-width: 767px)");
  const still = useMedia("(prefers-reduced-motion: reduce)");

  const [anim, setAnim] = useState<Anim>("sitting");
  const [dir, setDir] = useState<1 | -1>(1);
  const [big, setBig] = useState(false);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [bubbleOn, setBubbleOn] = useState(false);
  const [hover, setHover] = useState(false);
  /** The flipbook's page: which sequence it belongs to, and the frame. */
  const [page, setPage] = useState<{ key: string; i: number }>({ key: "", i: 0 });

  const s = useRef({ mode: "sit" as Mode, x: 0, y: Number.NaN, dir: 1 as 1 | -1, until: 0, nextEvent: 0, started: 0, hover: false, size: SIZE });
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** What the bubble is saying now (null when hidden), so the hover wink never covers or cuts short another line. */
  const saying = useRef<string | null>(null);

  const say = useRef((b: Bubble, ms: number) => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    saying.current = b.text;
    setBubble(b);
    setBubbleOn(true);
    if (ms > 0) hideTimer.current = setTimeout(() => {
      saying.current = null;
      setBubbleOn(false);
    }, ms);
  });
  const hush = useRef(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    saying.current = null;
    setBubbleOn(false);
  });

  const base = phone ? PHONE_SIZE : SIZE;
  const size = big ? BIG_SIZE : base;
  // Hover holds him still, facing you.
  const shown: Anim = hover && (anim === "walking" || anim === "sitting") ? "idle" : anim;
  const goingLeft = dir === -1 && shown === "walking";
  const seq = SEQ[shown];
  const frames = goingLeft && WALK_LEFT_FRAMES.length ? WALK_LEFT_FRAMES : seq.frames;
  const mirror = goingLeft && !WALK_LEFT_FRAMES.length && !!seq.mirrorLeft;
  const key = `${shown}:${goingLeft ? "L" : "R"}`;
  const frame = frames[(page.key === key ? page.i : 0) % Math.max(1, frames.length)];

  // Preload every frame once, so a swap never flickers. Says in the console which photos would make him livelier.
  useEffect(() => {
    for (const f of FRAMES) {
      const img = new window.Image();
      img.src = src(f);
    }
    const missing = [
      !named("sit", "sitting").length && "sit.png (or sit1.png, sit2.png …)",
      !WALK.length && "walk1.png, walk2.png … (a walking cycle, facing right)",
      !named("wave", "waving").length && "wave1.png, wave2.png",
      !named("happy", "celebrate").length && "happy.png",
    ].filter(Boolean);
    if (!FRAMES.length) console.info(`[mascot] no photos in public/mascot/photos/: using ${FALLBACK} for everything.`);
    if (missing.length) console.info(`[mascot] For more life, add to Photos/ and run scripts/prepare-mascot-photos.mjs: ${missing.join("; ")}.`);
  }, []);

  // The flipbook: turn the page every 1/fps seconds while the sequence has more than one frame (and motion is welcome).
  useEffect(() => {
    if (still || frames.length <= 1) return;
    let i = 0;
    const t = setInterval(() => {
      i = seq.loop ? (i + 1) % frames.length : Math.min(i + 1, frames.length - 1);
      setPage({ key, i });
    }, 1000 / seq.fps);
    return () => clearInterval(t);
  }, [key, frames, seq, still]);

  // The loop: where he is and what he is doing.
  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    const st = s.current;
    st.size = base;
    let raf = 0;
    let last = 0;
    let greeted = false;
    const place = () => {
      const y = Math.max(TOP_MIN, Math.min(window.innerHeight - st.size, st.y));
      el.style.transform = `translate3d(${Math.round(st.x)}px, ${Math.round(y)}px, 0)`;
    };
    const setMode = (m: Mode, now: number) => {
      st.mode = m;
      setAnim(ANIM_OF[m]);
      if (m === "walk") st.nextEvent = Math.max(st.nextEvent, now + 10000 + Math.random() * 5000);
    };
    const turn = (d: 1 | -1) => {
      st.dir = d;
      setDir(d);
    };
    const toward = (tx: number, ty: number, speed: number, dt: number) => {
      const dx = tx - st.x;
      const dy = ty - st.y;
      const dist = Math.hypot(dx, dy);
      const stepLen = speed * dt;
      if (dist <= stepLen || dist < 1) {
        st.x = tx;
        st.y = ty;
        return true;
      }
      st.x += (dx / dist) * stepLen;
      st.y += (dy / dist) * stepLen;
      if (Math.abs(dx) > 2) turn(dx > 0 ? 1 : -1);
      return false;
    };

    const frameStep = (now: number) => {
      if (!st.started) st.started = now;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const w = st.size * RATIO;
      const card = cardBox();
      const bounds = walkBounds(card.right);
      const walkY = card.top - WALK_ABOVE * (base / SIZE);

      if (phone && st.mode !== "run" && st.mode !== "celebrate" && st.mode !== "return") {
        st.x = window.innerWidth - w - 16;
        st.y = window.innerHeight - st.size - 16;
      }
      if (!greeted && now - st.started >= GREET_AT_MS) {
        greeted = true;
        if (st.mode === "sit" || phone) say.current({ text: "Hii! 👋" }, GREET_MS);
      }

      switch (st.mode) {
        case "sit": {
          if (!phone) {
            const c = contentBox();
            st.x = Math.max(bounds.lo, Math.min(bounds.hi, c.left + c.width * 0.6));
            st.y = card.top - SIT_ABOVE;
          }
          if (!phone && !still && now - st.started >= SIT_MS) setMode("walk", now);
          break;
        }
        case "walk": {
          st.y = Math.abs(st.y - walkY) < 1 ? walkY : st.y + (walkY - st.y) * Math.min(1, dt * 8);
          if (st.hover) break;
          if (now >= st.nextEvent) {
            // A wave (with hello) or a spin, at random.
            if (Math.random() < 0.5) {
              setMode("wave", now);
              st.until = now + WAVE_MS;
              say.current({ text: "Hii! 👋" }, WAVE_MS);
            } else {
              setMode("spin", now);
              st.until = now + SPIN_MS;
            }
            st.nextEvent = now + 10000 + Math.random() * 5000;
            break;
          }
          st.x += st.dir * WALK_SPEED * dt;
          if (st.x >= bounds.hi || st.x <= bounds.lo) {
            st.x = Math.max(bounds.lo, Math.min(bounds.hi, st.x));
            setMode("pause", now);
            st.until = now + TURN_PAUSE_MS;
          }
          break;
        }
        case "pause": {
          st.y = walkY;
          if (now >= st.until) {
            turn(st.x <= bounds.lo + 1 ? 1 : -1);
            setMode("walk", now);
          }
          break;
        }
        case "wave":
        case "spin":
        case "say": {
          if (!phone) st.y = walkY;
          if (now >= st.until && !st.hover) setMode(phone ? "sit" : "walk", now);
          break;
        }
        case "run": {
          const tx = window.innerWidth / 2 - (BIG_SIZE * RATIO) / 2;
          const ty = window.innerHeight / 2 - BIG_SIZE / 2;
          if (toward(tx, ty, RUN_SPEED, dt)) {
            setMode("celebrate", now);
            st.until = now + CELEBRATE_MS;
            st.size = BIG_SIZE;
            setBig(true);
            say.current({ text: "We'll get right back! 🎨\nYour request is noted!", big: true }, CELEBRATE_MS);
          }
          break;
        }
        case "celebrate": {
          if (now >= st.until) {
            st.size = base;
            setBig(false);
            setMode("return", now);
          }
          break;
        }
        case "return": {
          const tx = phone ? window.innerWidth - base * RATIO - 16 : Math.max(LEFT_BOUND, Math.min(bounds.hi, st.x));
          const ty = phone ? window.innerHeight - base - 16 : walkY;
          if (toward(tx, ty, RUN_SPEED, dt)) setMode(phone ? "sit" : "walk", now);
          break;
        }
      }
      if (Number.isNaN(st.y)) st.y = walkY;
      place();
      if (!still || st.mode === "run" || st.mode === "celebrate" || st.mode === "return") raf = requestAnimationFrame(frameStep);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      raf = requestAnimationFrame(frameStep);
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    const onSent = () => {
      if (st.mode === "run" || st.mode === "celebrate") return;
      hush.current();
      st.mode = "run";
      setAnim("celebrating");
      start();
    };
    const onScroll = () => {
      if (still) start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(DESIGN_REQUEST_SENT, onSent);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    if (!document.hidden) start();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(DESIGN_REQUEST_SENT, onSent);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [base, phone, still]);

  // Hover: he stops and winks (unless he is already saying something) until the pointer leaves.
  useEffect(() => {
    const st = s.current;
    st.hover = hover;
    if (hover) {
      if (["walk", "sit", "pause", "say", "wave", "spin"].includes(st.mode) && saying.current === null) say.current({ text: "😉" }, 0);
    } else if (saying.current === "😉") {
      hush.current();
    }
  }, [hover]);

  return (
    <div ref={layer} className={styles.layer} style={{ transform: "translate3d(-500px, -500px, 0)" }}>
      <button
        type="button"
        className={styles.character}
        style={{ width: size * RATIO, height: size }}
        onClick={() => {
          const st = s.current;
          if (st.mode === "run" || st.mode === "celebrate" || st.mode === "return") return;
          say.current({ text: pick(CLICK_LINES) }, SAY_MS);
          if (st.mode === "walk" || st.mode === "pause") {
            st.mode = "say";
            st.until = performance.now() + SAY_MS;
            setAnim("idle");
          }
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        aria-label="Sourabh Sir"
        title="Sourabh Sir"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a flipbook: the frame swaps several times a second (all preloaded above) */}
        <img src={src(frame)} alt="" draggable={false} className={styles.frame} style={{ height: size, width: "auto", transform: `scaleX(${mirror ? -1 : 1})` }} />
        {bubble && (
          <span role="status" className={`${styles.bubble} ${bubble.big ? styles.big : ""} ${bubbleOn ? styles.bubbleOn : ""}`}>
            {bubble.text.split("\n").map((l, i) => <span key={i} className="block">{l}</span>)}
          </span>
        )}
      </button>
    </div>
  );
}
