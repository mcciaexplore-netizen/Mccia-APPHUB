// Prepares Sourabh Sir's photo frames for the mascot's flipbook (src/components/mascot/DesignerMascot.tsx): takes the photos in a folder, makes
// the teal backdrop transparent, crops every frame to the SAME box (the union of where he is in all of them, so he keeps his size and
// place from frame to frame), scales them to 800 px tall (sharp even when the page is zoomed in) and saves them to public/mascot/photos/
// as WebP (transparent, a fraction of the size of PNG) under the names the mascot looks for.
// The mascot (src/components/mascot/DesignerMascot.tsx) uses them by these names.
//
//   node scripts/prepare-mascot-photos.mjs [photos]      (then: node scripts/prepare-mascot-rig.mjs)
//
// Names: give the photos the names below (or edit NAMES) — sit*.png, walk*.png, wave*.png, spin*.png, happy*.png, idle.png, front.png …
// The photos from 2 December 2026 are a turnaround (he stands; front, back and both sides), named here by angle for the spin.

import sharp from "sharp";
import { mkdir, readdir } from "node:fs/promises";

const from = process.argv[2] ?? "photos";
const out = "public/mascot/photos";
const HEIGHT = 800;

/** Source file → frame name. Files not listed keep their own name (lower case). */
const NAMES = {
  "7.png": "front.webp", //   0°: facing you
  "6.png": "spin2.webp", //  45°: turning to his left
  "4.png": "side-right.webp", //  90°: facing right
  "8.png": "spin4.webp", // 135°: back, looking right
  "5.png": "back.webp", // 180°
  "1.png": "spin6.webp", // 225°: back, looking left
  "3.png": "side-left.webp", // 270°: facing left
};
// Only the turnaround photos are frames: 2.png is a screenshot of the idea, the "sourabh sir" pictures are the cartoon character.
const isFrame = (f) => Object.hasOwn(NAMES, f);

/** The teal backdrop (and the floor's soft shadow on it): flood-filled from the edges, plus any clearly teal pixel inside. */
async function cutOut(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const teal = (i) => data[i + 1] - data[i] > 8 && data[i + 2] - data[i] > 2;
  const strong = (i) => data[i + 1] - data[i] > 18 && data[i + 2] - data[i] > 12 && Math.max(data[i], data[i + 1], data[i + 2]) > 55;
  const bg = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const p = stack.pop();
    if (bg[p] || !teal(p * 4)) continue;
    bg[p] = 1;
    const x = p % w;
    if (x > 0) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
  for (let p = 0; p < w * h; p++) if (strong(p * 4)) bg[p] = 1;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let p = 0; p < w * h; p++) {
    const x = p % w;
    const y = (p / w) | 0;
    if (bg[p]) {
      data[p * 4 + 3] = 0;
      continue;
    }
    const n = (x > 0 && bg[p - 1]) + (x < w - 1 && bg[p + 1]) + (p >= w && bg[p - w]) + (p < w * (h - 1) && bg[p + w]);
    if (n >= 2) data[p * 4 + 3] = 110;
    else if (n === 1) data[p * 4 + 3] = 200;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { data, w, h, box: { x0, y0, x1, y1 } };
}

const files = (await readdir(from)).filter(isFrame).sort();
if (!files.length) throw new Error(`no photos in ${from}`);
const cut = [];
for (const f of files) {
  cut.push({ f, ...(await cutOut(`${from}/${f}`)) });
  console.log(`  cut out ${f}`);
}
// One box for all frames (with a little room), so he does not jump between frames.
const W = cut[0].w;
const H = cut[0].h;
if (cut.some((c) => c.w !== W || c.h !== H)) throw new Error("the photos must all be the same size (one camera, one framing)");
const pad = 8;
const left = Math.max(0, Math.min(...cut.map((c) => c.box.x0)) - pad);
const top = Math.max(0, Math.min(...cut.map((c) => c.box.y0)) - pad);
const right = Math.min(W - 1, Math.max(...cut.map((c) => c.box.x1)) + pad);
const bottom = Math.min(H - 1, Math.max(...cut.map((c) => c.box.y1)) + pad);
const region = { left, top, width: right - left + 1, height: bottom - top + 1 };
console.log(`common box ${region.width} × ${region.height} at ${left},${top}`);

await mkdir(out, { recursive: true });
const frames = [];
for (const c of cut) {
  const name = NAMES[c.f];
  const info = await sharp(c.data, { raw: { width: c.w, height: c.h, channels: 4 } })
    .extract(region)
    .resize({ height: HEIGHT, kernel: "lanczos3" })
    .webp({ quality: 92, alphaQuality: 100, effort: 6, smartSubsample: true })
    .toFile(`${out}/${name}`);
  frames.push(name);
  console.log(`  ${name}  ${info.width} × ${info.height}  ${(info.size / 1024).toFixed(0)} KB`);
}
console.log(`${frames.length} frames in ${out}: ${frames.sort().join(", ")}`);
