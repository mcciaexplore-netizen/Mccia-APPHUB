/**
 * The Design Team mascot's animation frames (src/components/mascot/DesignTeamIllustration.tsx).
 *
 * Every frame is a pre-rendered WebP of the WHOLE illustration (1255 × 316, the same canvas, scale and placement as
 * public/mascot/design-team-mascot.webp, transparent background), so a frame simply replaces the picture: nothing is stretched,
 * rotated or moved in code. Put the files in public/mascot/frames/ and list them below in playing order.
 *
 * Until a state has frames, it shows the existing illustration (the live mascot does not change). A listed frame that fails to
 * load is skipped, so a missing file never shows as a broken image.
 *
 * Expected files (names are a suggestion; only this list matters):
 *   look-left/01.webp …     idle: head turns to his left and back
 *   look-right/01.webp …    idle: head turns to his right and back
 *   prepare/01.webp …       turns to the visitor, eyebrows up, hand rising to cup beside his mouth, leaning forward
 *   shout/body-01.webp …    (optional) shouting body loop: head moving with the emphasis, sound lines, mouth closed
 *   shout/mouth-closed.webp, shout/mouth-half.webp, shout/mouth-open.webp
 *                           the shouting pose with each mouth shape (sound lines included); switched while he speaks
 *   recovery/01.webp …      hand lowers, settles back into the seated pose
 */

export const FRAME_W = 1255;
export const FRAME_H = 316;

export type Mouth = "closed" | "half" | "open";

export type FrameSet = {
  /** Frames played in order (empty: the state shows the idle illustration). */
  frames: string[];
  /** Milliseconds each frame is shown. */
  frameMs: number;
  /** The least time the state lasts even with no frames, so the sequence keeps its rhythm. */
  minMs: number;
};

export type ShoutFrames = FrameSet & {
  /** The shouting pose with each mouth shape; null until drawn. Takes precedence over `frames` while he speaks. */
  mouth: Record<Mouth, string | null>;
};

const f = (path: string) => `/mascot/frames/${path}`;
void f; // used when frames are listed below, e.g. frames: [f("prepare/01.webp"), f("prepare/02.webp")]

export const FRAMES: {
  lookLeft: FrameSet;
  lookRight: FrameSet;
  prepare: FrameSet;
  shouting: ShoutFrames;
  recovery: FrameSet;
} = {
  lookLeft: { frames: [], frameMs: 120, minMs: 1400 },
  lookRight: { frames: [], frameMs: 120, minMs: 1400 },
  prepare: { frames: [], frameMs: 70, minMs: 350 },
  shouting: { frames: [], frameMs: 110, minMs: 0, mouth: { closed: null, half: null, open: null } },
  recovery: { frames: [], frameMs: 80, minMs: 400 },
};

/** Every file listed above, for preloading. */
export function allFrameSources(): string[] {
  const s = FRAMES.shouting;
  return [
    ...FRAMES.lookLeft.frames,
    ...FRAMES.lookRight.frames,
    ...FRAMES.prepare.frames,
    ...s.frames,
    ...Object.values(s.mouth).filter((m): m is string => !!m),
    ...FRAMES.recovery.frames,
  ];
}
