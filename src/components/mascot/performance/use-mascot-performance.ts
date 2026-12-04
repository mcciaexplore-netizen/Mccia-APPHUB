"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BODY_LAYER, FRAMES, HEAD_LAYER, allFrameSources, headFrameSources, type FrameSet, type Mouth } from "./frames";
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
 * The hook decides WHICH pre-rendered frame to show (`frame`: a whole-picture frame, or null for the idle picture; `headFrame`: a turned
 * head) and the head layer's sideways `tilt`, the one thing done by rotation. Nothing else is moved, stretched or rotated. Frames that are
 * not drawn yet, or fail to load, are skipped (see frames.ts).
 */

export const CATEGORY_PICKED = "design:category-picked";
export type CategoryPickedDetail = { name: string };

/** Called by the request form when a design category is ticked. */
export function announceCategoryPicked(name: string) {
  window.dispatchEvent(new CustomEvent<CategoryPickedDetail>(CATEGORY_PICKED, { detail: { name } }));
}

export type MascotState = "idle" | "lookLeft" | "lookRight" | "prepare" | "shouting" | "recovery";

const IDLE_EVERY_MS: [number, number] = [6000, 10000]; // idle: a look around now and then
const FIRST_IDLE_MS = 2500;
const HOLD_MS = 1000; // looking left / right, or tilted, he holds for a second
const TILT_MS = 700; // how long a tilt takes (the CSS transition in DesignTeamIllustration)
const TILT_DEG: [number, number] = [5, 8];
const SPEAK_NOD_DEG = 3; // while shouting, his head moves a little with each word
/** While he speaks: the mouth goes open → half → closed …, restarting at "open" on each word the voice reports. */
const MOUTH_STEP_MS = 95;
const MOUTH_CYCLE: Mouth[] = ["open", "half", "closed", "half", "open", "half", "closed", "closed"];

export function useMascotPerformance() {
  const [state, setState] = useState<MascotState>("idle");
  const [frame, setFrame] = useState<string | null>(null);
  const [mouth, setMouth] = useState<Mouth>("closed");
  const [line, setLine] = useState<string | null>(null);
  /** The head layer's sideways tilt (degrees, about his neck), and the head-layer frame shown when he turns (null: facing you). */
  const [tilt, setTilt] = useState(0);
  const [headFrame, setHeadFrame] = useState<string | null>(null);
  /** The body and head layers have loaded (until then the whole picture shows), and which head frames exist. */
  const [layers, setLayers] = useState(false);
  const [heads, setHeads] = useState<string[]>([]);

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

  // Preload the layers and every listed frame (decoded, so switching never flickers); remember which ones exist. A listed frame that is
  // not there (not drawn yet) is skipped quietly.
  useEffect(() => {
    let live = true;
    const load = (src: string) => {
      const img = new window.Image();
      img.decoding = "async";
      img.src = src;
      return img.decode().then(
        () => true,
        () => false,
      );
    };
    void Promise.all([load(BODY_LAYER), load(HEAD_LAYER)]).then(([b, h]) => live && setLayers(b && h));
    for (const src of allFrameSources())
      void load(src).then((ok) => {
        if (!ok) return console.debug(`[mascot] frame not drawn yet, skipped: ${src}`);
        ready.current.add(src);
        if (live && headFrameSources().includes(src)) setHeads((h) => (h.includes(src) ? h : [...h, src]));
      });
    const stopVoices = warmUpVoices();
    return () => {
      live = false;
      stopVoices();
    };
  }, []);

  /** The shout: prepare → shouting (speaking) → recovery → idle. */
  const perform = useCallback(
    async (category: string) => {
      const token = ++run.current;
      clearTimers();
      stopSpeaking();
      busy.current = true;
      setTilt(0);
      setHeadFrame(null); // whatever the idle look was doing, he faces you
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
            setTilt((t) => (t > 0 ? -SPEAK_NOD_DEG : SPEAK_NOD_DEG)); // and his head moves with the emphasis
          },
          onEnd: finish,
        });
        later(finish, estimate + 4000); // a voice that never reports its end must not hold him in the shout
      });
      live = false;
      if (!spoken) return;
      setTilt(0);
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

  // Idle, every 6–10 s (not while shouting, not for visitors who prefer less motion, not in a hidden tab): he turns his head to his left,
  // holds, back to the centre, then to his right, holds, back (only if the head frames are drawn: see frames.ts), and now and then tilts
  // his head sideways 5–8°, holds, and straightens. With no head frames, the tilt is all he does.
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let id = 0;
    const turn = async (dir: "lookLeft" | "lookRight", token: number) => {
      const frames = FRAMES[dir].frames.filter((s) => ready.current.has(s));
      if (!frames.length) return true;
      setState(dir);
      for (const s of frames) {
        setHeadFrame(s);
        if (!(await wait(FRAMES[dir].frameMs, token))) return false;
      }
      if (!(await wait(HOLD_MS, token))) return false;
      for (const s of [...frames].reverse().slice(1)) {
        setHeadFrame(s);
        if (!(await wait(FRAMES[dir].frameMs, token))) return false;
      }
      setHeadFrame(null);
      if (!(await wait(FRAMES[dir].frameMs, token))) return false;
      setState("idle");
      return true;
    };
    const cycle = async () => {
      const token = ++run.current;
      const canTurn = [...FRAMES.lookLeft.frames, ...FRAMES.lookRight.frames].some((s) => ready.current.has(s));
      if (canTurn) {
        if (!(await turn("lookLeft", token))) return;
        if (!(await wait(400, token))) return;
        if (!(await turn("lookRight", token))) return;
      }
      if (!canTurn || Math.random() < 0.5) {
        const [lo, hi] = TILT_DEG;
        setTilt((lo + Math.random() * (hi - lo)) * (Math.random() < 0.5 ? -1 : 1));
        if (!(await wait(TILT_MS + HOLD_MS, token))) return;
        setTilt(0);
        await wait(TILT_MS, token);
      }
    };
    const schedule = (ms: number) => {
      id = window.setTimeout(async () => {
        if (!busy.current && !document.hidden) await cycle();
        const [a, b] = IDLE_EVERY_MS;
        schedule(a + Math.random() * (b - a));
      }, ms);
    };
    schedule(FIRST_IDLE_MS);
    return () => window.clearTimeout(id);
  }, [wait]);

  // Leaving the page: silence and stop everything.
  useEffect(
    () => () => {
      run.current++;
      clearTimers();
      stopSpeaking();
    },
    [clearTimers],
  );

  return { state, frame, mouth, line, tilt, headFrame, layers, heads };
}
