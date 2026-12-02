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
 *   First 5 seconds: he sits on the page's main heading (the first h1), just after its text: body bobbing 2px, head tilting 3°, legs
 *   dangling and swinging one after the other.
 *   Then he walks across the screen 120px from the top at 60px a second, in side view (mirrored when going left): legs scissoring a step
 *   every 0.4s, body rising with each step, shoulders swaying, head leaning forward and nodding. He turns at each edge.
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
/** The hip line (where he sits), as a share of his height. */
const HIP = 0.58;

const LINES = ["Design karo! 🎨", "Dekh raha hoon main! 👀", "Achha kaam kar rahe ho! 👍", "Chalo jaldi karo! ⏰", "Mujhe disturb mat karo! 😤"];
const SIT_MS = 5000;
const TALK_MS = 2000;
const SPEED = 60; // px per second
const WALK_TOP = 120;
const DESKTOP_H = 80;
const PHONE_H = 50;
const EDGE = 8;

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

  // Where he is: on the heading (following it as the page scrolls), walking, or in the phone's corner.
  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    let raf = 0;
    let last = 0;
    const place = (left: number, top: number) => {
      el.style.transform = `translate3d(${Math.round(left)}px, 0, 0)`;
      el.style.top = `${Math.round(top)}px`;
    };

    if (phone) {
      el.style.transition = "none";
      place(window.innerWidth - (FRONT.w / FRONT.h) * PHONE_H - 16, window.innerHeight - PHONE_H - 16);
      const onResize = () => place(window.innerWidth - (FRONT.w / FRONT.h) * PHONE_H - 16, window.innerHeight - PHONE_H - 16);
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }

    if (phase === "sit" || still) {
      el.style.transition = "none";
      const w = (FRONT.w / FRONT.h) * DESKTOP_H;
      const sit = () => {
        const h1 = document.querySelector<HTMLElement>(".page-slot h1") ?? document.querySelector<HTMLElement>("main h1, h1");
        let left = window.innerWidth - w - 24;
        let top = WALK_TOP;
        if (h1) {
          // Seated just after the heading's text, hips level with the top of the letters, legs hanging down beside them. With no room
          // after the text, on its first letters instead.
          const range = document.createRange();
          range.selectNodeContents(h1);
          const t = range.getBoundingClientRect();
          const text = t.width ? t : h1.getBoundingClientRect();
          left = text.right + 6 + w < window.innerWidth - EDGE ? text.right + 6 : text.left + 4;
          top = text.top + 4 - DESKTOP_H * HIP;
        }
        x.current = Math.max(EDGE, left);
        place(x.current, top);
        if (!still) raf = requestAnimationFrame(sit);
      };
      sit();
      if (still) {
        const onScroll = () => sit();
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll);
        return () => {
          window.removeEventListener("scroll", onScroll);
          window.removeEventListener("resize", onScroll);
        };
      }
      return () => cancelAnimationFrame(raf);
    }

    // Walking: drop to the walking line (a short slide, set by the CSS transition), then step every frame.
    el.style.transition = "";
    place(x.current, WALK_TOP);
    const step = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (!stopped.current) {
        const w = (SIDE.w / SIDE.h) * DESKTOP_H;
        const max = window.innerWidth - w - EDGE;
        x.current += dirRef.current * SPEED * dt;
        if (x.current >= max) {
          x.current = max;
          dirRef.current = -1;
          setDir(-1);
        } else if (x.current <= EDGE) {
          x.current = EDGE;
          dirRef.current = 1;
          setDir(1);
        }
        el.style.transform = `translate3d(${Math.round(x.current)}px, 0, 0)`;
      }
      raf = requestAnimationFrame(step);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      raf = requestAnimationFrame(step);
    };
    // Paused while the tab is hidden (the browser slows frames then anyway; this stops them).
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
    <div ref={layer} className={styles.layer} style={{ top: WALK_TOP }}>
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
