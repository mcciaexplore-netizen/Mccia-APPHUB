// Separates Sourabh Sir's arm from his body in the mascot's photo frames, so the arm can swing without a second, painted-on arm showing
// behind it (src/components/mascot/DesignerMascot.tsx). From public/mascot/photos/ (made by prepare-mascot-photos.mjs) it writes
// public/mascot/rig/:
//
//   side-right-body.png, side-left-body.png   the profile photos without the near arm; where the arm covered the shirt or the trousers,
//                                             the gap is filled by mirroring the cloth beside it (row by row), so the body stays whole
//   side-right-arm.png,  side-left-arm.png    the near arm alone (shoulder to fingers); the mascot also uses it, shaded, as the far arm
//   front-body.png, front-arm.png             the front photo without / with only his right arm (it hangs clear of his body, so the
//                                             space it leaves is simply background), for the wave
//
//   node scripts/prepare-mascot-rig.mjs
//
// The arm outlines are in percent of the frame (x, y), traced on the frames; keep them in step with the joints in DesignerMascot.tsx.

import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const from = "public/mascot/photos";
const out = "public/mascot/rig";

const ARMS = {
  "side-right": { outline: "32 30, 50 30, 49 40, 51 48, 58 51, 62 56, 61 62, 55 66, 44 65, 40 58, 39 50, 35 44, 32 36", fill: true, mirrorFrom: "right" },
  "side-left": { outline: "50 30, 67 30, 67 35, 64 40, 62 45, 60.5 50, 60 58, 57 64, 47 66, 41 63, 38 57, 41 52, 49 48, 51 40", fill: true, mirrorFrom: "left" },
  // On the front photo everything left of his torso from the sleeve's end down is that arm (and the background round it): the whole
  // region is cut, so nothing of the arm, not even a soft edge, stays on the body.
  front: { outline: "0 35.5, 27 35.5, 25.5 38, 23.5 42, 23.5 75, 0 75", fill: false, grow: 1 },
};

/** The outline as a mask the size of the frame (white inside), grown a little (2px; more round the front arm, which has only background
 * around it) so the arm's soft edge goes with it and leaves no faint outline behind. */
async function mask(w, h, outline, grow = 2) {
  const pts = outline.split(",").map((p) => p.trim().split(/\s+/).map(Number)).map(([x, y]) => `${(x / 100) * w},${(y / 100) * h}`).join(" ");
  const svg = `<svg width="${w}" height="${h}"><polygon points="${pts}" fill="#fff" stroke="#fff" stroke-width="${grow * 2}" stroke-linejoin="round"/></svg>`;
  const { data } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
  return data; // 0..255 per pixel
}

await mkdir(out, { recursive: true });
for (const [name, arm] of Object.entries(ARMS)) {
  const { data, info } = await sharp(`${from}/${name}.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const m = await mask(w, h, arm.outline, arm.grow);
  const inArm = (x, y) => m[y * w + x] > 127;
  const opaque = (x, y) => data[(y * w + x) * 4 + 3] > 200;

  // Below the shirt's hem the outline also takes in trouser round the hand: that is trouser, not arm (dark, brown, not skin).
  const hemY = Math.round(h * 0.5);
  // Measured on the photos: trouser has red only ~26–30 above green (e.g. 92,66,46), skin ~55–65 (193,129,101), even in shadow.
  const trouser = (p) => data[p * 4] - data[p * 4 + 1] < 40 && data[p * 4] < 160;
  // (Only on the profiles, where the hand lies over the trousers; on the front photo everything in the region is arm or background.)
  const isArm = (x, y) => inArm(x, y) && (!arm.fill || y < hemY || !trouser(y * w + x));

  // The arm alone.
  const armPx = Buffer.alloc(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!isArm(x, y)) continue;
      for (let c = 0; c < 3; c++) armPx[p * 4 + c] = data[p * 4 + c];
      armPx[p * 4 + 3] = Math.round((data[p * 4 + 3] * m[p]) / 255);
    }
  }

  // Only the arm itself: the largest connected piece (loose specks of trouser caught in the outline are dropped).
  {
    const seen = new Uint8Array(w * h);
    let best = [];
    for (let p0 = 0; p0 < w * h; p0++) {
      if (seen[p0] || armPx[p0 * 4 + 3] < 40) continue;
      const comp = [];
      const stack = [p0];
      seen[p0] = 1;
      while (stack.length) {
        const p = stack.pop();
        comp.push(p);
        const x = p % w;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
          if (q < 0 || q >= w * h || seen[q] || armPx[q * 4 + 3] < 40) continue;
          seen[q] = 1;
          stack.push(q);
        }
      }
      if (comp.length > best.length) best = comp;
    }
    const keep = new Uint8Array(w * h);
    for (const p of best) keep[p] = 1;
    // keep the soft edge next to the arm too
    for (let p = 0; p < w * h; p++) {
      if (keep[p] || armPx[p * 4 + 3] === 0) continue;
      const x = p % w;
      const near = (x > 0 && keep[p - 1]) || (x < w - 1 && keep[p + 1]) || (p >= w && keep[p - w]) || (p < w * (h - 1) && keep[p + w]);
      if (!near) armPx[p * 4 + 3] = 0;
    }
  }

  // A clean outline: no one-pixel spurs (an opening: shrink by a pixel, grow back), and a soft one-pixel edge.
  {
    const solid = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) solid[p] = armPx[p * 4 + 3] > 100 ? 1 : 0;
    const morph = (src, keepIf) => {
      const out = new Uint8Array(w * h);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const n = [p - 1, p + 1, p - w, p + w, p - w - 1, p - w + 1, p + w - 1, p + w + 1].map((q) => src[q]);
        out[p] = keepIf(src[p], n) ? 1 : 0;
      }
      return out;
    };
    const eroded = morph(solid, (c, n) => c === 1 && n.every((v) => v === 1));
    const opened = morph(eroded, (c, n) => c === 1 || n.some((v) => v === 1));
    for (let p = 0; p < w * h; p++) {
      if (!opened[p]) {
        // a pixel just outside the clean shape keeps a little of its colour as the soft edge
        const x = p % w;
        const near = (x > 0 && opened[p - 1]) || (x < w - 1 && opened[p + 1]) || (p >= w && opened[p - w]) || (p < w * (h - 1) && opened[p + w]);
        armPx[p * 4 + 3] = near ? Math.min(armPx[p * 4 + 3], 90) : 0;
      } else if (armPx[p * 4 + 3] < 140) {
        armPx[p * 4 + 3] = 140;
      }
    }
  }

  // The shoulder: the outline's top is a straight cut through the shirt; it fades in over a few pixels so the arm joins the body softly
  // (and the shaded far arm never shows a square shoulder behind his back).
  if (arm.fill) {
    let top = h;
    for (let p = 0; p < w * h; p++) if (armPx[p * 4 + 3] > 0) { top = Math.floor(p / w); break; }
    const fade = Math.round(h * 0.06);
    for (let y = top; y < top + fade && y < h; y++) {
      const k = (y - top) / fade;
      for (let x = 0; x < w; x++) armPx[(y * w + x) * 4 + 3] = Math.round(armPx[(y * w + x) * 4 + 3] * k * k);
    }
  }

  // The body without it. His outline in each row is where the photo is opaque (in a profile the arm lies within it; where it runs along
  // his back, its edge is his outline). Inside the outline, the arm's place is filled from the cloth round it: first each hidden pixel takes the
  // nearest cloth in its row, then the patch is smoothed (each pixel the average of its neighbours, many times over) and given a faint
  // grain, so it reads as more shirt / trouser rather than a smear or stripes.
  const body = Buffer.from(data);
  const hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let lo = -1;
    let hi = -1;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 60) { if (lo < 0) lo = x; hi = x; }
    for (let x = 0; x < w; x++) {
      // On the body the whole outlined area is the gap (on the profiles: filled with cloth, no speckle of the old pixels left between).
      if (!(arm.fill ? inArm(x, y) : isArm(x, y))) continue;
      const p = y * w + x;
      if (!arm.fill || lo < 0 || x < lo || x > hi) {
        body[p * 4 + 3] = 0;
        continue;
      }
      hole[p] = 1;
      let d = 1;
      while (d < w) {
        if (x + d < w && !inArm(x + d, y) && opaque(x + d, y)) { for (let c = 0; c < 3; c++) body[p * 4 + c] = data[(p + d) * 4 + c]; break; }
        if (x - d >= 0 && !inArm(x - d, y) && opaque(x - d, y)) { for (let c = 0; c < 3; c++) body[p * 4 + c] = data[(p - d) * 4 + c]; break; }
        d++;
      }
      body[p * 4 + 3] = 255;
    }
  }
  for (let pass = 0; pass < 80; pass++) {
    for (let p = 0; p < w * h; p++) {
      if (!hole[p]) continue;
      const x = p % w;
      let r = 0, g = 0, b = 0, n = 0;
      // Shirt is blended only from shirt, trouser only from trouser (above / below the hem), so no brown bleeds into the beige.
      const above = p < hemY * w;
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (q < 0 || q >= w * h || (q === p - 1 && x === 0) || (q === p + 1 && x === w - 1) || body[q * 4 + 3] < 200) continue;
        if (q < hemY * w !== above) continue;
        r += body[q * 4]; g += body[q * 4 + 1]; b += body[q * 4 + 2]; n++;
      }
      if (n) { body[p * 4] = r / n; body[p * 4 + 1] = g / n; body[p * 4 + 2] = b / n; }
    }
  }
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 6;
  for (let p = 0; p < w * h; p++) if (hole[p]) { const j = rnd(); for (let c = 0; c < 3; c++) body[p * 4 + c] = Math.max(0, Math.min(255, body[p * 4 + c] + j)); }
  const save = (buf, file) => sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 9 }).toFile(`${out}/${file}`);
  await save(body, `${name}-body.png`);
  await save(armPx, `${name}-arm.png`);
  console.log(`  ${name}-body.png, ${name}-arm.png  (${w} × ${h})`);
}
