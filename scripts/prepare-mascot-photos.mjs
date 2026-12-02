// Prepares Sourabh Sir's photo frames for the mascot's flipbook (src/components/mascot/Mascot.tsx): takes the photos in a folder, makes
// the teal backdrop transparent, crops every frame to the SAME box (the union of where he is in all of them, so he keeps his size and
// place from frame to frame), scales them to 400 px tall and saves them to public/mascot/photos/ under the names the mascot looks for.
// It also writes src/components/mascot/photos.json, the list of frames there, which the mascot builds its sequences from.
//
//   node scripts/prepare-mascot-photos.mjs [Photos]
//
// Names: give the photos the names below (or edit NAMES) — sit*.png, walk*.png, wave*.png, spin*.png, happy*.png, idle.png, front.png …
// The photos from 2 December 2026 are a turnaround (he stands; front, back and both sides), named here by angle for the spin.

import sharp from "sharp";
import { mkdir, readdir, writeFile } from "node:fs/promises";

const from = process.argv[2] ?? "Photos";
const out = "public/mascot/photos";
const HEIGHT = 400;

/** Source file → frame name. Files not listed keep their own name (lower case). */
const NAMES = {
  "c3fa14be-03d2-4881-a397-d4186383ab7d.png": "front.png", //   0°: facing you
  "1f5eaf13-1431-450c-aaf4-00310ecdc627.png": "spin2.png", //  45°: turning to his left
  "a69f2b8b-c9fb-4f25-bb94-2384ed483204.png": "side-right.png", //  90°: facing right
  "6fdb136e-e776-468c-a250-170b10708634.png": "spin4.png", // 135°: back, looking right
  "c9217e31-e672-4e34-8923-2ad9c4857bb8.png": "back.png", // 180°
  "975d5922-9e65-4373-80c8-4f57b680b347.png": "spin6.png", // 225°: back, looking left
  "b98234c2-0557-4c31-b94d-b0dc6eaac752.png": "side-left.png", // 270°: facing left
};
const SKIP = new Set(["bestfit.png"]); // a screenshot of the idea, not a frame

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

const files = (await readdir(from)).filter((f) => /\.(png|jpe?g|webp)$/i.test(f) && !SKIP.has(f)).sort();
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
  const name = NAMES[c.f] ?? c.f.toLowerCase();
  const info = await sharp(c.data, { raw: { width: c.w, height: c.h, channels: 4 } })
    .extract(region)
    .resize({ height: HEIGHT })
    .png({ compressionLevel: 9 })
    .toFile(`${out}/${name}`);
  frames.push(name);
  console.log(`  ${name}  ${info.width} × ${info.height}  ${(info.size / 1024).toFixed(0)} KB`);
}
const ratio = Math.round((region.width / region.height) * 10000) / 10000;
await writeFile("src/components/mascot/photos.json", `${JSON.stringify({ frames: frames.sort(), ratio }, null, 2)}\n`);
console.log(`src/components/mascot/photos.json: ${frames.length} frames, width / height ${ratio}`);
