"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import styles from "./mascot.module.css";

/**
 * Sourabh Sir, the Design pages' mascot. One picture (public/mascot/sourabh-front.png), 120px tall (80px on phones), animated in CSS
 * (mascot.module.css); the script only moves him (one requestAnimationFrame loop, stopped while the tab is hidden).
 *
 *   0–5 s    sits on the top edge of the page's first card, 60% across the content; says "Hii! 👋" after 2 s.
 *   then     walks along that edge (55px a second) between the sidebar and the cards' right edge, mirrored when going left; at each
 *            end he waits a moment and turns. Every 8–12 s he says hello (2 s) without stopping.
 *   click    a grumble for 2 s.   hover   stops and winks until the pointer leaves.
 *   request  when a design request is sent (the request form fires "design:request-submitted"), he runs to the middle of the screen,
 *            grows to 180px, jumps for joy and says "We'll get right back!" for 3 s, then shrinks and goes back to walking.
 *   phones   he stays in the bottom-right corner (hello, click and the request celebration still work).
 *
 * The layer never takes clicks (only he does); he never goes under the hub's top bar or below the screen.
 */

/**
 * The puppet, put together from the body parts cut out of the character sheet (public/mascot/parts/, scripts/extract-mascot-parts.mjs).
 * Laid out in the parts' own pixels on a NATIVE_W × NATIVE_H board, then scaled to his height. Drawn in this order (later on top): each
 * foot under its trouser leg and moving with it, the arms under the sleeves, the torso, the head over the collar. Joints: the neck (head),
 * the shoulders (arms), the hips (legs).
 */
const NATIVE_W = 112;
const NATIVE_H = 294;
const RATIO = NATIVE_W / NATIVE_H; // his width / height
const PART = (name: string) => `/mascot/parts/${name}.png`;
type Img = { src: string; x: number; y: number; w: number; h: number };
const LEGS: { key: "legL" | "legR"; x: number; y: number; w: number; h: number; leg: Img; foot: Img }[] = [
  { key: "legL", x: 28, y: 168, w: 28, h: 126, leg: { src: PART("leg-left"), x: 0, y: 0, w: 28, h: 103 }, foot: { src: PART("foot-left"), x: -9, y: 86, w: 33, h: 36 } },
  { key: "legR", x: 56, y: 168, w: 26, h: 126, leg: { src: PART("leg-right"), x: 0, y: 0, w: 26, h: 103 }, foot: { src: PART("foot-right"), x: 0, y: 86, w: 33, h: 36 } },
];
const ARMS: { key: "armL" | "armR"; img: Img }[] = [
  { key: "armL", img: { src: PART("arm-left"), x: 9, y: 104, w: 26, h: 84 } },
  { key: "armR", img: { src: PART("arm-right"), x: 78, y: 104, w: 24, h: 84 } },
];
const TORSO: Img = { src: PART("torso"), x: 9, y: 80, w: 94, h: 96 };
// His own face (from the proper character picture; the sheet's head is a different face), hair to beard, over the shirt's neckline.
const HEAD: Img = { src: PART("head"), x: 14, y: 0, w: 84, h: 94 };
const SIZE = 120;
const PHONE_SIZE = 80;
const BIG_SIZE = 180;
const SIT_MS = 5000;
const GREET_AT_MS = 2000;
const GREET_MS = 2500;
const SAY_MS = 2000;
const CELEBRATE_MS = 3000;
const WALK_SPEED = 55;
const RUN_SPEED = 150;
const TURN_PAUSE_MS = 300;
const TOP_MIN = 60;
/** How far above the card's top edge his top is: sitting (legs cross into the card) and walking (feet on the edge). */
const SIT_ABOVE = 70;
const WALK_ABOVE = 110;

const WALK_LINES = ["Hii! 👋", "Hey there! 😊", "Design karo! 🎨", "Dekh raha hoon! 👀", "Achha kaam! 👍"];
const CLICK_LINES = ["Mujhe disturb mat karo! 😤", "Busy hoon main! 💼", "Kya chahiye? 🤔"];
const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];


/** The event the request form fires once a request has been accepted. */
export const DESIGN_REQUEST_SENT = "design:request-submitted";

type Look = "sit" | "walk" | "stand" | "run" | "happy";
type Bubble = { text: string; big?: boolean };
type Mode = "sit" | "walk" | "pause" | "say" | "run" | "celebrate" | "return";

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

/**
 * The first white card of the page's content (not the sidebar): where he sits and walks. Its top edge and its right edge (he never walks
 * past the cards into the empty margin). Without a card: a line 200px down, and the right edge of the content's max-width box (or the
 * screen less 300px).
 */
function cardBox(): { top: number; right: number } {
  const main = document.querySelector("main") ?? document.body;
  const h1 = main.querySelector("h1")?.getBoundingClientRect();
  const found = main.querySelectorAll<HTMLElement>("section, .rounded-xl, .rounded-lg, .bg-white, [class*='card']");
  for (const el of found) {
    if (el.closest("aside, nav, header")) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 240 && r.height >= 40 && (!h1 || r.top >= h1.bottom - 1)) return { top: r.top, right: r.right };
  }
  const box = main.querySelector<HTMLElement>("[class*='max-w']")?.getBoundingClientRect();
  return { top: 200, right: box && box.width >= 240 ? box.right : window.innerWidth - 300 };
}

/** Where he may walk (his left side): from just past the sidebar (230px) to 140px before the cards' right edge. */
const LEFT_BOUND = 230;
const RIGHT_GAP = 140;
const walkBounds = (right: number) => ({ lo: LEFT_BOUND, hi: Math.max(LEFT_BOUND, right - RIGHT_GAP) });

/** The content area (right of the sidebar). */
function contentBox(): { left: number; width: number } {
  const slots = document.querySelectorAll<HTMLElement>(".page-slot");
  const r = (slots[slots.length - 1] ?? document.body).getBoundingClientRect();
  return { left: r.left, width: r.width || window.innerWidth };
}

export function Mascot() {
  const layer = useRef<HTMLDivElement>(null);
  const phone = useMedia("(max-width: 767px)");
  const still = useMedia("(prefers-reduced-motion: reduce)");

  const [look, setLook] = useState<Look>("sit");
  const [dir, setDir] = useState<1 | -1>(1);
  const [big, setBig] = useState(false);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [bubbleOn, setBubbleOn] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);

  // Live state for the loop (changed by events, read every frame).
  const s = useRef({ mode: "sit" as Mode, x: 0, y: Number.NaN, dir: 1 as 1 | -1, until: 0, nextHi: 0, started: 0, hover: false, size: SIZE });
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** What the bubble is saying now (null when it is hidden), so the hover wink never covers or cuts short another line. */
  const saying = useRef<string | null>(null);

  /** Shows a bubble for `ms` (0 = until hidden), fading in and out. */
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
      const h = st.size;
      const y = Math.max(TOP_MIN, Math.min(window.innerHeight - h, st.y));
      el.style.transform = `translate3d(${Math.round(st.x)}px, ${Math.round(y)}px, 0)`;
    };
    const setMode = (m: Mode, now: number) => {
      st.mode = m;
      if (m === "walk") setLook("walk");
      else if (m === "sit") setLook("sit");
      else if (m === "run" || m === "return") setLook("run");
      else if (m === "celebrate") setLook("happy");
      else setLook("stand");
      if (m === "walk") st.nextHi = Math.max(st.nextHi, now + 8000 + Math.random() * 4000);
    };
    const turn = (d: 1 | -1) => {
      st.dir = d;
      setDir(d);
    };
    /** Moves toward (tx, ty) at `speed`; true once there. */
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

    const frame = (now: number) => {
      if (!st.started) st.started = now;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const w = st.size * RATIO;
      const card = cardBox();
      const edge = card.top;
      const bounds = walkBounds(card.right);
      const walkY = edge - WALK_ABOVE * (base / SIZE);

      if (phone) {
        // Phones: in the corner, standing.
        if (st.mode !== "run" && st.mode !== "celebrate" && st.mode !== "return") {
          st.x = window.innerWidth - w - 16;
          st.y = window.innerHeight - st.size - 16;
        }
      }

      // Hello, 2 s in.
      if (!greeted && now - st.started >= GREET_AT_MS) {
        greeted = true;
        if (st.mode === "sit" || phone) say.current({ text: "Hii! 👋" }, GREET_MS);
      }

      switch (st.mode) {
        case "sit": {
          if (!phone) {
            const c = contentBox();
            // 60% across the content, kept over the card (never in the margin past it).
            st.x = Math.max(bounds.lo, Math.min(bounds.hi, c.left + c.width * 0.6));
            st.y = edge - SIT_ABOVE;
          }
          if (!phone && !still && now - st.started >= SIT_MS) setMode("walk", now);
          break;
        }
        case "walk": {
          // Up from sitting to the walking line over a moment (no jump), then on it.
          st.y = Math.abs(st.y - walkY) < 1 ? walkY : st.y + (walkY - st.y) * Math.min(1, dt * 8);
          if (st.hover) break;
          if (now >= st.nextHi) {
            // Says hello as he walks on (every 8–12 s).
            say.current({ text: pick(WALK_LINES) }, SAY_MS);
            st.nextHi = now + 8000 + Math.random() * 4000;
          }
          const { lo, hi } = bounds;
          st.x += st.dir * WALK_SPEED * dt;
          if (st.x >= hi || st.x <= lo) {
            st.x = Math.max(lo, Math.min(hi, st.x));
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
        case "say": {
          st.y = phone ? st.y : walkY;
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
          const tx = phone ? window.innerWidth - base * RATIO - 16 : Math.max(LEFT_BOUND, Math.min(walkBounds(card.right).hi, st.x));
          const ty = phone ? window.innerHeight - base - 16 : walkY;
          if (toward(tx, ty, RUN_SPEED, dt)) setMode(phone ? "sit" : "walk", now);
          break;
        }
      }
      if (Number.isNaN(st.y)) st.y = walkY;
      place();
      // Reduced motion: no loop while he sits; it runs only to carry out a request's celebration and his way back.
      if (!still || st.mode === "run" || st.mode === "celebrate" || st.mode === "return") raf = requestAnimationFrame(frame);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const onVisibility = () => {
      setPaused(document.hidden);
      if (document.hidden) cancelAnimationFrame(raf);
      else start();
    };
    // A request was sent: run to the middle and celebrate.
    const onSent = () => {
      if (st.mode === "run" || st.mode === "celebrate") return;
      hush.current();
      st.mode = "run";
      setLook("run");
      start();
    };
    // Reduced motion: no walking loop; placed again on scroll and resize.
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

  // Hover: he stops and winks until the pointer leaves.
  useEffect(() => {
    const st = s.current;
    st.hover = hover;
    if (hover) {
      // A wink, unless he is already saying something (a greeting, a click line).
      if ((st.mode === "walk" || st.mode === "sit" || st.mode === "pause" || st.mode === "say") && saying.current === null) say.current({ text: "😉" }, 0);
    } else if (saying.current === "😉") {
      hush.current();
    }
  }, [hover]);

  // Hover shows him standing; otherwise the loop's look.
  const shown: Look = hover && (look === "walk" || look === "sit") ? "stand" : look;

  return (
    <div ref={layer} className={styles.layer} style={{ transform: "translate3d(-500px, -500px, 0)" }}>
      <button
        type="button"
        className={`${styles.character} ${styles[shown]} ${paused ? styles.paused : ""}`}
        style={{ width: size * RATIO, height: size }}
        onClick={() => {
          const st = s.current;
          if (st.mode === "run" || st.mode === "celebrate" || st.mode === "return") return;
          say.current({ text: pick(CLICK_LINES) }, SAY_MS);
          if (st.mode === "walk" || st.mode === "pause") {
            st.mode = "say";
            st.until = performance.now() + SAY_MS;
            setLook("stand");
          }
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        aria-label="Sourabh Sir"
        title="Sourabh Sir"
      >
        <span aria-hidden className={styles.shadow} />
        <span aria-hidden className={`${styles.step} ${styles.stepL}`} />
        <span aria-hidden className={`${styles.step} ${styles.stepR}`} />
        <span className={styles.puppet} style={{ width: NATIVE_W, height: NATIVE_H, transform: `scale(${size / NATIVE_H})` }}>
          <span className={styles.flip} style={{ transform: `scaleX(${dir})` }}>
            <span className={styles.bobber}>
              {LEGS.map((l) => (
                <span key={l.key} className={`${styles.part} ${styles[l.key]}`} style={{ left: l.x, top: l.y, width: l.w, height: l.h }}>
                  <Piece img={l.foot} />
                  <Piece img={l.leg} />
                </span>
              ))}
              {ARMS.map((a) => (
                <span key={a.key} className={`${styles.part} ${styles[a.key]}`} style={{ left: a.img.x, top: a.img.y, width: a.img.w, height: a.img.h }}>
                  <Piece img={{ ...a.img, x: 0, y: 0 }} />
                </span>
              ))}
              <span className={`${styles.part} ${styles.torso}`} style={{ left: TORSO.x, top: TORSO.y, width: TORSO.w, height: TORSO.h }}>
                <Piece img={{ ...TORSO, x: 0, y: 0 }} />
              </span>
              <span className={`${styles.part} ${styles.head}`} style={{ left: HEAD.x, top: HEAD.y, width: HEAD.w, height: HEAD.h }}>
                <Piece img={{ ...HEAD, x: 0, y: 0 }} />
              </span>
            </span>
          </span>
        </span>
        {bubble && (
          <span role="status" className={`${styles.bubble} ${bubble.big ? styles.big : ""} ${bubbleOn ? styles.bubbleOn : ""}`}>
            {bubble.text.split("\n").map((l, i) => <span key={i} className="block">{l}</span>)}
          </span>
        )}
      </button>
    </div>
  );
}

/** One part's picture, placed in its part's box (in the parts' own pixels). */
function Piece({ img }: { img: Img }) {
  return <Image src={img.src} alt="" width={img.w} height={img.h} unoptimized draggable={false} style={{ position: "absolute", left: img.x, top: img.y, width: img.w, height: img.h }} />;
}
