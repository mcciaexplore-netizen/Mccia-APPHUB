"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import styles from "./mascot.module.css";

/**
 * Sourabh Sir, the Design pages' mascot (public/mascot/, cut out of the character sheet).
 *
 *   First 5 seconds: he stands on the page's main heading (the first h1), bobbing a little.
 *   Then he walks across the screen 120px from the top at 60px a second, turning at each edge (the side view that faces his way).
 *   Click: he stops and says something for 2 seconds, then walks on. Hover: he stops and bobs until the pointer leaves.
 *   Phones (under 768px): smaller, he stays in the bottom-right corner (click still talks).
 *
 * Movement is one requestAnimationFrame loop writing the position straight to the element (no React render per frame); it stops while the
 * tab is hidden. Only the character takes clicks: the layer around him never blocks the page. With "reduce motion" he stands still.
 */

const FRONT = { src: "/mascot/sourabh-front.png", w: 96, h: 300 };
const LEFT = { src: "/mascot/sourabh-left.png", w: 64, h: 300 };
const RIGHT = { src: "/mascot/sourabh-right.png", w: 65, h: 300 };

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
  const img = phase === "walk" && !phone && !still ? (dir === 1 ? RIGHT : LEFT) : FRONT;
  const width = Math.round((img.w / img.h) * height);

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
      const sit = () => {
        const h1 = document.querySelector<HTMLElement>(".page-slot h1") ?? document.querySelector<HTMLElement>("main h1, h1");
        const r = h1?.getBoundingClientRect();
        const left = r ? r.left + 4 : window.innerWidth - (FRONT.w / FRONT.h) * DESKTOP_H - 24;
        const top = r ? r.top - DESKTOP_H + 6 : WALK_TOP;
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
        const w = (RIGHT.w / RIGHT.h) * DESKTOP_H;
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

  return (
    <div ref={layer} className={styles.layer} style={{ top: WALK_TOP }}>
      <button
        type="button"
        className={`${styles.character} ${moving ? styles.walk : still ? "" : styles.bob}`}
        style={{ width, height }}
        onClick={talk}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        aria-label="Sourabh Sir says something"
        title="Sourabh Sir"
      >
        <Image src={img.src} alt="" width={width} height={height} priority={false} draggable={false} style={{ height, width }} />
        {line && (
          <span role="status" className={`${styles.bubble} ${bubbleLeft ? styles.bubbleLeft : ""}`}>{line}</span>
        )}
      </button>
    </div>
  );
}
