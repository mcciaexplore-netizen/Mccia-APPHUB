"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useMascotPerformance } from "./performance/use-mascot-performance";

/**
 * The Design Team's mascot illustration on the Request a Design page (/design/request): the approved artwork
 * (public/mascot/design-team-mascot.webp, 1255 × 316), shown as supplied, at the top right of the page's header space with its bottom
 * edge on the top edge of the first card ("What do you need?").
 *
 * It is positioned inside the page's own box (the page wrapper is `relative`), so it takes no room in the layout (the header does not
 * grow) and scrolls with the page, under the hub's sticky top bar. It is ~420px wide, narrower when the space beside the heading is
 * smaller (never under 300px), and hidden when there is not room for it beside the heading and description. Purely decorative: it never
 * takes clicks.
 *
 * He comes alive through pre-rendered frames of the same picture (./performance): when a design category is picked he shouts
 * "ACHHA! … CHAHIYE!", and now and then he looks around. A frame replaces the picture while it shows; until the frames are drawn,
 * the picture stays as it is (the voice still speaks).
 */

const SRC = "/mascot/design-team-mascot.webp";
const IMG_W = 1255;
const IMG_H = 316;
const MAX_W = 420;
const MIN_W = 300;
const GAP = 24; // clear of the heading / description text

/** The page's first card below the heading: the "What do you need?" container. */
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

/** Where the heading and its description end on the right (in the window). */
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

type Place = { left: number; top: number; width: number } | null;

export function DesignTeamIllustration() {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place>(null);
  const { state, frame, mouth } = useMascotPerformance();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const host = el.offsetParent as HTMLElement | null;
        const card = findCard();
        if (!host || !card) return setPlace(null);
        const h = host.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        // As wide as the room to the right of the heading allows (up to 420px); not drawn at all below 300px.
        const room = c.right - Math.max(headingEnd(), c.left) - GAP;
        const width = Math.min(MAX_W, room);
        if (width < MIN_W) return setPlace(null);
        const height = (width * IMG_H) / IMG_W;
        setPlace({ left: c.right - h.left - width, top: c.top - h.top - height, width });
      });
    };
    measure();
    // The card moves if anything above it changes height (fonts loading, the form's first render) or the window is resized.
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    const card = findCard();
    if (card) ro.observe(card);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  return (
    <div
      ref={box}
      aria-hidden
      data-mascot-state={state}
      data-mascot-mouth={mouth}
      style={{
        position: "absolute",
        left: place?.left ?? 0,
        top: place?.top ?? 0,
        width: place?.width ?? MAX_W,
        aspectRatio: `${IMG_W} / ${IMG_H}`,
        visibility: place ? "visible" : "hidden",
        pointerEvents: "none",
        zIndex: 10, // under the hub's sticky top bar (z-index 30)
        // The artwork's backdrop is transparent (scripts/prepare-design-team-mascot.mjs); where its blue wave meets the picture's left and
        // right edges, fade it out so no straight edge shows. Only the outer strips, clear of the mascot and the objects on the desk.
        maskImage: "linear-gradient(to right, transparent 0, #000 6%, #000 98%, transparent 100%)",
        WebkitMaskImage: "linear-gradient(to right, transparent 0, #000 6%, #000 98%, transparent 100%)",
      }}
    >
      <Image
        src={SRC}
        alt=""
        width={IMG_W}
        height={IMG_H}
        priority
        sizes="420px"
        draggable={false}
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", visibility: frame ? "hidden" : "visible" }}
      />
      {frame && (
        // A pre-rendered frame of the whole picture (same canvas), already loaded and decoded: shown in place of it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={frame}
          alt=""
          draggable={false}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", display: "block" }}
        />
      )}
    </div>
  );
}
