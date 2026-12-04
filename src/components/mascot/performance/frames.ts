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
 * The idle picture is drawn in two layers made by scripts/prepare-design-team-mascot.mjs (same canvas): the body (head painted out) and
 * the head alone, which tilts sideways about his neck (HEAD_PIVOT) with CSS rotation. Tilting is the only thing done in code; turning
 * the head left or right needs drawn head frames:
 *
 *   head/left-1.webp, head/left-2.webp    HEAD LAYER frames (transparent except his head, same canvas, neck at HEAD_PIVOT): his head
 *   head/right-1.webp, head/right-2.webp  turned to his left / right, about 8° (-1) and 15–20° (-2). Listed below already: drop the
 *                                         files in public/mascot/frames/head/ and he turns. One file per side (-2) also works.
 *
 * Whole-picture frames (replace the entire picture while shown):
 *   prepare/01.webp …       turns to the visitor, eyebrows up, hand rising to cup beside his mouth, leaning forward
 *   shout/body-01.webp …    (optional) shouting body loop: head moving with the emphasis, sound lines, mouth closed
 *   shout/mouth-closed.webp, shout/mouth-half.webp, shout/mouth-open.webp
 *                           the shouting pose with each mouth shape (sound lines included); switched while he speaks
 *   recovery/01.webp …      hand lowers, settles back into the seated pose
 */

export const FRAME_W = 1255;
export const FRAME_H = 316;

/** The idle picture's two layers (scripts/prepare-design-team-mascot.mjs). */
export const BODY_LAYER = "/mascot/design-team-mascot-body.webp";
export const HEAD_LAYER = "/mascot/design-team-mascot-head.webp";
/** Where his neck is on the canvas (px): the head tilts about this point. */
export const HEAD_PIVOT = { x: 842, y: 215 };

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

export const FRAMES: {
  lookLeft: FrameSet;
  lookRight: FrameSet;
  prepare: FrameSet;
  shouting: ShoutFrames;
  recovery: FrameSet;
} = {
  // Head-layer frames, from the centre outwards; missing files are skipped (then he only tilts).
  lookLeft: { frames: [f("head/left-1.webp"), f("head/left-2.webp")], frameMs: 450, minMs: 0 },
  lookRight: { frames: [f("head/right-1.webp"), f("head/right-2.webp")], frameMs: 450, minMs: 0 },
  prepare: { frames: [], frameMs: 70, minMs: 350 },
  shouting: { frames: [], frameMs: 110, minMs: 0, mouth: { closed: null, half: null, open: null } },
  recovery: { frames: [], frameMs: 80, minMs: 400 },
};

/** The head-layer frames (turning), drawn over the head layer. */
export const headFrameSources = () => [...FRAMES.lookLeft.frames, ...FRAMES.lookRight.frames];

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
