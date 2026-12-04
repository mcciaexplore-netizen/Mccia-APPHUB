import type { Line } from "./dialogue";

/**
 * The mascot's voice: the browser's speech synthesis, with an Indian Hindi voice when the device has one (hi-IN), else Indian
 * English (en-IN), else the default voice asked to speak Hindi. Only one line at a time: a new line cancels the one playing.
 */

let voices: SpeechSynthesisVoice[] = [];

function synth(): SpeechSynthesis | null {
  return typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
}

/** Voices load asynchronously in some browsers (Chrome): read them now and again when they arrive. */
export function warmUpVoices(): () => void {
  const s = synth();
  if (!s) return () => {};
  const load = () => (voices = s.getVoices());
  load();
  s.addEventListener("voiceschanged", load);
  return () => s.removeEventListener("voiceschanged", load);
}

function pickVoice(): SpeechSynthesisVoice | null {
  const by = (test: (v: SpeechSynthesisVoice) => boolean) => voices.find(test) ?? null;
  const lang = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace("_", "-");
  return (
    by((v) => lang(v) === "hi-in") ??
    by((v) => lang(v).startsWith("hi")) ??
    by((v) => lang(v) === "en-in") ??
    null
  );
}

export type SpeakHandlers = {
  onStart?: () => void;
  /** At each word (where the voice reports words; not all do). */
  onWord?: () => void;
  /** When the line is over, spoken or not (no speech support, an error, cancelled): always called once. */
  onEnd: () => void;
};

/** Keeps the utterance referenced while it plays (Chrome can drop events of an utterance nothing refers to). */
let current: SpeechSynthesisUtterance | null = null;

export function stopSpeaking() {
  const s = synth();
  if (current) {
    const u = current;
    current = null;
    u.onstart = u.onboundary = u.onend = u.onerror = null;
  }
  s?.cancel();
}

/** Speaks the line; returns roughly how long it should take (ms), for a safety timeout. */
export function speak(line: Line, h: SpeakHandlers): number {
  stopSpeaking();
  const words = line.roman.split(/\s+/).length;
  const estimate = 900 + words * 380;
  const s = synth();
  if (!s) {
    // No speech here: keep the timing so the animation still plays through.
    h.onStart?.();
    window.setTimeout(h.onEnd, estimate); // the caller ignores it if the run was replaced meanwhile
    return estimate;
  }
  const voice = pickVoice();
  const hindi = !!voice && voice.lang.toLowerCase().startsWith("hi");
  const u = new SpeechSynthesisUtterance(hindi || !voice ? line.hindi : line.roman);
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? "hi-IN";
  u.rate = 1.05;
  u.pitch = 1.1; // excited, not angry
  u.volume = 1;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    if (current === u) current = null;
    h.onEnd();
  };
  u.onstart = () => h.onStart?.();
  u.onboundary = (e) => {
    if (e.name === "word" || e.name === undefined) h.onWord?.();
  };
  u.onend = end;
  u.onerror = end;
  current = u;
  s.speak(u);
  return estimate;
}
