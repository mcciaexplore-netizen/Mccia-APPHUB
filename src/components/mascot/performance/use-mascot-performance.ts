"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FRAMES, allFrameSources, type FrameSet, type Mouth } from "./frames";
import { dialogueFor } from "./dialogue";
import { speak, stopSpeaking, warmUpVoices } from "./speech";

/**
 * The Design Team mascot's performance, as a state machine:
 *
 *   idle ──(now and then)──▶ lookLeft / lookRight ──▶ idle
 *   idle ──(a category is picked)──▶ prepare ──▶ shouting (speaks; mouth open / half / closed) ──▶ recovery ──▶ idle
 *
 * Picking another category at any point starts the performance again from `prepare`: the line being spoken is cancelled and every
 * pending step is dropped (each run has a number; a step from an older run does nothing), so animations and voices never overlap.
 *
 * The hook only decides WHICH pre-rendered frame to show (`frame`: a URL, or null for the idle illustration); it never moves, stretches
 * or rotates anything. Frames that are not drawn yet, or fail to load, are skipped (see frames.ts).
 */

export const CATEGORY_PICKED = "design:category-picked";
export type CategoryPickedDetail = { name: string };

/** Called by the request form when a design category is ticked. */
export function announceCategoryPicked(name: string) {
  window.dispatchEvent(new CustomEvent<CategoryPickedDetail>(CATEGORY_PICKED, { detail: { name } }));
}

export type MascotState = "idle" | "lookLeft" | "lookRight" | "prepare" | "shouting" | "recovery";

const LOOK_EVERY_MS: [number, number] = [7000, 13000]; // idle: a look around now and then
/** While he speaks: the mouth goes open → half → closed …, restarting at "open" on each word the voice reports. */
const MOUTH_STEP_MS = 95;
const MOUTH_CYCLE: Mouth[] = ["open", "half", "closed", "half", "open", "half", "closed", "closed"];

export function useMascotPerformance() {
  const [state, setState] = useState<MascotState>("idle");
  const [frame, setFrame] = useState<string | null>(null);
  const [mouth, setMouth] = useState<Mouth>("closed");
  const [line, setLine] = useState<string | null>(null);

  const run = useRef(0); // the current performance; older steps check it and stop
  const timers = useRef(new Set<number>());
  const ready = useRef(new Set<string>()); // frames that have loaded
  const busy = useRef(false); // a shout is under way (no looking around meanwhile)

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms);
    timers.current.add(id);
    return id;
  }, []);
  const clearTimers = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current.clear();
  }, []);
  const wait = useCallback((ms: number, token: number) => new Promise<boolean>((res) => later(() => res(run.current === token), ms)), [later]);

  /** Plays a state's frames once (those that have loaded); resolves false if the run was replaced meanwhile. */
  const play = useCallback(
    async (set: FrameSet, token: number) => {
      const frames = set.frames.filter((s) => ready.current.has(s));
      const start = performance.now();
      for (const s of frames) {
        if (run.current !== token) return false;
        setFrame(s);
        if (!(await wait(set.frameMs, token))) return false;
      }
      const left = set.minMs - (performance.now() - start);
      return left > 0 ? wait(left, token) : run.current === token;
    },
    [wait],
  );

  // Preload every listed frame (decoded, so switching never flickers); remember which ones exist.
  useEffect(() => {
    for (const src of allFrameSources()) {
      const img = new window.Image();
      img.decoding = "async";
      img.src = src;
      img
        .decode()
        .then(() => ready.current.add(src))
        .catch(() => console.warn(`[mascot] frame not available, skipped: ${src}`));
    }
    return warmUpVoices();
  }, []);

  /** The shout: prepare → shouting (speaking) → recovery → idle. */
  const perform = useCallback(
    async (category: string) => {
      const token = ++run.current;
      clearTimers();
      stopSpeaking();
      busy.current = true;
      const d = dialogueFor(category);
      setLine(d.text);
      setMouth("closed");

      setState("prepare");
      if (!(await play(FRAMES.prepare, token))) return;

      setState("shouting");
      const sh = FRAMES.shouting;
      const body = sh.frames.filter((s) => ready.current.has(s));
      const mouthFrame = (m: Mouth) => {
        const src = sh.mouth[m];
        return src && ready.current.has(src) ? src : null;
      };
      let step = 0;
      let bodyAt = 0;
      let speaking = false;
      let live = true; // the shouting loop runs until the line is over
      const show = (m: Mouth) => {
        setMouth(m);
        setFrame(mouthFrame(m) ?? (body.length ? body[bodyAt % body.length] : null));
      };
      show("closed");
      // The body loop (if drawn) runs for the whole shout; the mouth only moves while the voice is speaking.
      const tick = () => {
        if (!live || run.current !== token) return;
        bodyAt++;
        show(speaking ? MOUTH_CYCLE[step++ % MOUTH_CYCLE.length] : "closed");
        later(tick, speaking ? MOUTH_STEP_MS : sh.frameMs);
      };
      later(tick, MOUTH_STEP_MS);

      const spoken = await new Promise<boolean>((done) => {
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          speaking = false;
          done(run.current === token);
        };
        const estimate = speak(d, {
          onStart: () => {
            if (run.current === token) speaking = true;
          },
          onWord: () => {
            if (run.current !== token) return;
            speaking = true;
            step = 0; // each word opens the mouth again
          },
          onEnd: finish,
        });
        later(finish, estimate + 4000); // a voice that never reports its end must not hold him in the shout
      });
      live = false;
      if (!spoken) return;
      show("closed");
      if (!(await play(sh, token))) return; // the shout's least duration (and the body loop, once)

      setState("recovery");
      if (!(await play(FRAMES.recovery, token))) return;

      setState("idle");
      setFrame(null);
      setLine(null);
      busy.current = false;
    },
    [clearTimers, later, play],
  );

  // A category picked on the form: perform (again, from the start, if he is already shouting).
  useEffect(() => {
    const onPick = (e: Event) => {
      const name = (e as CustomEvent<CategoryPickedDetail>).detail?.name;
      if (name) void perform(name);
    };
    window.addEventListener(CATEGORY_PICKED, onPick);
    return () => window.removeEventListener(CATEGORY_PICKED, onPick);
  }, [perform]);

  // Idle: now and then he looks left or right (not while shouting, not for visitors who prefer less motion, not in a hidden tab).
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let id = 0;
    const schedule = () => {
      const [a, b] = LOOK_EVERY_MS;
      id = window.setTimeout(async () => {
        if (!busy.current && !document.hidden) {
          const token = ++run.current;
          const dir = Math.random() < 0.5 ? "lookLeft" : "lookRight";
          setState(dir);
          const finished = await play(FRAMES[dir], token);
          if (finished) {
            setState("idle");
            setFrame(null);
          }
        }
        schedule();
      }, a + Math.random() * (b - a));
    };
    schedule();
    return () => window.clearTimeout(id);
  }, [play]);

  // Leaving the page: silence and stop everything.
  useEffect(
    () => () => {
      run.current++;
      clearTimers();
      stopSpeaking();
    },
    [clearTimers],
  );

  return { state, frame, mouth, line };
}
