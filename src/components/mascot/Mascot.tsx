"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import styles from "./mascot.module.css";

/**
 * Sourabh Sir, the Design pages' mascot (public/mascot/, cut out of the character sheet).
 *
 * He is put together from pieces of one picture: head, body and legs are each the whole picture clipped to that region, turned about its
 * joint (neck, hip) by CSS animations (mascot.module.css). His hands are in his pockets in every drawing, so his arms move with his
 * shoulders rather than swinging on their own.
 *
 *   First 5 seconds: he sits on the top edge of the page's first card like on a wall (the edge through his hips, his legs dangling inside
 *   the card), just after the heading's text: body bobbing, head tilting, legs swinging.
 *   Then he walks along that edge (only his feet cross it) at 60px a second, in side view (mirrored when going left), leaning forward:
 *   legs scissoring a step every 0.3s, body bouncing 5px with each step, shoulders swaying. He turns at each end of the card.
 *   130px tall (90px on phones).
 *   Click: he stops and says something for 2 seconds, then walks on. Hover: he stops and bobs until the pointer leaves.
 *   Phones (under 768px): smaller, he stays in the bottom-right corner (click still talks).
 *
 * Movement is one requestAnimationFrame loop writing the position straight to the element (no React render per frame); it stops while the
 * tab is hidden. Only the character takes clicks: the layer around him never blocks the page. With "reduce motion" he stands still.
 */

type Piece = { key: string; clip: string; origin: string; back?: boolean };
type View = { src: string; w: number; h: number; pieces: Piece[] };

// Where each piece is in its picture (percent of the picture), and the joint it turns about. Drawn in this order (later on top).
const FRONT: View = {
  src: "/mascot/sourabh-front.png", w: 96, h: 300,
  pieces: [
    { key: "legL", clip: "inset(56% 50% 0 0)", origin: "25% 58%" },
    { key: "legR", clip: "inset(56% 0 0 50%)", origin: "75% 58%" },
    { key: "body", clip: "inset(21% 0 42% 0)", origin: "50% 58%" },
    { key: "head", clip: "inset(0 0 73% 0)", origin: "50% 24%" },
  ],
};
// The side view faces right; walking left, the whole figure is mirrored.
const SIDE: View = {
  src: "/mascot/sourabh-right.png", w: 65, h: 300,
  pieces: [
    { key: "legB", clip: "inset(56% 0 0 0)", origin: "55% 58%", back: true },
    { key: "legF", clip: "inset(56% 0 0 0)", origin: "55% 58%" },
    { key: "body", clip: "inset(19% 0 42% 0)", origin: "50% 58%" },
    { key: "head", clip: "inset(0 0 75% 0)", origin: "45% 22%" },
  ],
};

const LINES = ["Design karo! 🎨", "Dekh raha hoon main! 👀", "Achha kaam kar rahe ho! 👍", "Chalo jaldi karo! ⏰", "Mujhe disturb mat karo! 😤"];
const SIT_MS = 5000;
const TALK_MS = 2000;
const SPEED = 60; // px per second
const DESKTOP_H = 130;
const PHONE_H = 90;
const EDGE = 8;
/** Share of his height above the card's top edge: sitting (the edge through his hips), walking (only his feet cross it). */
const SIT_LINE = 0.55;
const WALK_LINE = 0.85;
/** Never under the hub's top bar. */
const TOP_MIN = 64;

/** The first card of the page's content (not the sidebar): what he sits and walks on. Without one, a line 200px down the screen. */
function cardBox(): { top: number; left: number; right: number } {
  const slot = document.querySelector(".page-slot") ?? document.body;
  const h1 = slot.querySelector("h1")?.getBoundingClientRect();
  for (const el of slot.querySelectorAll<HTMLElement>(".ds-card, section, [class*='card'], [class*='rounded'], [class*='bg-white']")) {
    const r = el.getBoundingClientRect();
    if (r.width >= 240 && r.height >= 40 && (!h1 || r.top >= h1.bottom - 1)) return { top: r.top, left: r.left, right: r.right };
  }
  const s = slot.getBoundingClientRect();
  return { top: 200, left: Math.max(EDGE, s.left), right: Math.min(window.innerWidth - EDGE, s.right || window.innerWidth) };
}

/** Where the page heading's text ends (px from the left), or null without a heading. */
function headingEnd(): number | null {
  const h1 = document.querySelector(".page-slot h1") ?? document.querySelector("h1");
  if (!h1) return null;
  const range = document.createRange();
  range.selectNodeContents(h1);
  const r = range.getBoundingClientRect();
  return r.width ? r.right : h1.getBoundingClientRect().right;
}

type Phase = "sit" | "walk";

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

export function Mascot() {
  const layer = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("sit");
  const [dir, setDir] = useState<1 | -1>(1);
  const [hover, setHover] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [bubbleLeft, setBubbleLeft] = useState(false);
  const phone = useMedia("(max-width: 767px)");
  const still = useMedia("(prefers-reduced-motion: reduce)");

  // Live values for the animation loop (read every frame without re-running effects).
  const x = useRef(EDGE);
  const dirRef = useRef<1 | -1>(1);
  const stopped = useRef(false);
  useEffect(() => {
    stopped.current = hover || line !== null;
  }, [hover, line]);

  const height = phone ? PHONE_H : DESKTOP_H;
  const view = phase === "walk" && !phone && !still ? SIDE : FRONT;
  const width = Math.round((view.w / view.h) * height);

  // After 5 seconds on the heading, off he goes (not on phones, nor with reduced motion).
  useEffect(() => {
    if (phone || still) return;
    const t = setTimeout(() => setPhase("walk"), SIT_MS);
    return () => clearTimeout(t);
  }, [phone, still]);

  // Where he is: sitting on the first card's top edge, walking along it, or in the phone's corner. One requestAnimationFrame loop places
  // him every frame (so he stays on the card's edge as the page scrolls or resizes); it stops while the tab is hidden.
  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    let raf = 0;
    let last = 0;
    let y = Number.NaN;
    const place = (left: number, top: number) => {
      el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    };

    if (phone) {
      const corner = () => place(window.innerWidth - (FRONT.w / FRONT.h) * PHONE_H - 16, window.innerHeight - PHONE_H - 16);
      corner();
      window.addEventListener("resize", corner);
      return () => window.removeEventListener("resize", corner);
    }

    const sitting = phase === "sit" || still;
    const frame = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const card = cardBox();
      if (sitting) {
        // Sitting on the card's top edge like on a wall: the edge goes through his hips, his legs hang inside the card. Across: just after
        // the heading's text, kept over the card.
        const w = (FRONT.w / FRONT.h) * DESKTOP_H;
        const textEnd = headingEnd();
        const lo = card.left + 16;
        const hi = card.right - w - 16;
        x.current = Math.max(lo, Math.min(hi, textEnd != null ? textEnd + 12 : (card.left + card.right) / 2 - w / 2));
        y = card.top - DESKTOP_H * SIT_LINE;
        place(x.current, Math.max(TOP_MIN, y));
      } else {
        // Walking on the card's top edge: only his feet cross the line. From one side of the card to the other, turning at each end.
        const w = (SIDE.w / SIDE.h) * DESKTOP_H;
        const lo = card.left + 8;
        const hi = Math.min(window.innerWidth - 120, card.right - w - 8);
        if (!stopped.current) {
          x.current += dirRef.current * SPEED * dt;
          if (x.current >= hi) {
            x.current = hi;
            dirRef.current = -1;
            setDir(-1);
          } else if (x.current <= lo) {
            x.current = lo;
            dirRef.current = 1;
            setDir(1);
          }
        }
        const target = card.top - DESKTOP_H * WALK_LINE;
        // He steps up from sitting to the walking line over a moment, then follows the edge as the page scrolls.
        y = Number.isNaN(y) ? target : y + (target - y) * Math.min(1, dt * 10);
        place(x.current, Math.max(TOP_MIN, y));
      }
      if (!still) raf = requestAnimationFrame(frame);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    if (still) {
      // Reduced motion: placed once, and again when the page scrolls or resizes.
      const once = () => {
        last = 0;
        frame(performance.now());
      };
      once();
      window.addEventListener("scroll", once, { passive: true });
      window.addEventListener("resize", once);
      return () => {
        window.removeEventListener("scroll", once);
        window.removeEventListener("resize", once);
      };
    }
    if (!sitting) y = cardBox().top - DESKTOP_H * SIT_LINE;
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    document.addEventListener("visibilitychange", onVisibility);
    if (!document.hidden) start();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [phase, phone, still]);

  // The speech bubble goes after 2 seconds.
  useEffect(() => {
    if (!line) return;
    const t = setTimeout(() => setLine(null), TALK_MS);
    return () => clearTimeout(t);
  }, [line]);

  const talk = () => {
    // Near the right edge the bubble opens to the left, so it is never cut off.
    setBubbleLeft(phone || x.current > window.innerWidth - 220);
    setLine((prev) => {
      const others = LINES.filter((l) => l !== prev);
      return others[Math.floor(Math.random() * others.length)];
    });
  };

  const moving = phase === "walk" && !phone && !still && !hover && line === null;
  // What his body is doing: sitting on the heading, walking, or standing (stopped, or on a phone). Reduced motion: none of it.
  const mode = still ? "" : phone ? styles.idle : phase === "sit" ? styles.sitting : moving ? styles.walking : styles.idle;

  return (
    <div ref={layer} className={styles.layer}>
      <button
        type="button"
        className={`${styles.character} ${mode} ${view === SIDE && dir === -1 ? styles.mirror : ""}`}
        style={{ width, height }}
        onClick={talk}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        aria-label="Sourabh Sir says something"
        title="Sourabh Sir"
      >
        <span className={styles.figure}>
          <span className={styles.bobber}>
            {view.pieces.map((p) => (
              <span key={`${view.src}-${p.key}`} className={`${styles.part} ${styles[p.key]} ${p.back ? styles.back : ""}`} style={{ clipPath: p.clip, transformOrigin: p.origin }}>
                <Image src={view.src} alt="" width={width} height={height} draggable={false} />
              </span>
            ))}
          </span>
        </span>
        {line && (
          <span role="status" className={`${styles.bubble} ${bubbleLeft ? styles.bubbleLeft : ""}`}>{line}</span>
        )}
      </button>
    </div>
  );
}
