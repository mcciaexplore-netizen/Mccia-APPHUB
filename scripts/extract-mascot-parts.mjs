// Cuts Sourabh Sir's body parts into public/mascot/parts/, with the teal backdrop made transparent and each part trimmed to itself. The
// mascot (src/components/mascot/Mascot.tsx) is put together from these.
//
//   node scripts/extract-mascot-parts.mjs ["sourabh sir 1.png"] ["assets/mascot/sourabh-character.png"]
//
// The HEAD comes from the proper character picture (assets/mascot/sourabh-character.png, 1254 × 1254: his own face); the sheet's head is
// a different face. Everything else comes from the character sheet's "Body Parts (Modular / Rigging Ready)" panel (bottom right). Boxes
// are in each picture's own pixels, measured on it. The legs are one pair of trousers in the sheet: they are split down the middle.

import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const sheet = process.argv[2] ?? "sourabh sir 1.png";
const character = process.argv[3] ?? "assets/mascot/sourabh-character.png";
const out = "public/mascot/parts";

const meta = await sharp(sheet).metadata();
console.log(`sheet ${sheet}: ${meta.width} × ${meta.height}`);
if (meta.width !== 1536 || meta.height !== 1024) console.warn("  not 1536 × 1024: the boxes below may need adjusting");

// "Left" and "right" are as seen on screen (the character's own right is the viewer's left).
const PARTS = [
  { name: "torso", left: 1138, top: 840, width: 106, height: 108 },
  { name: "arm-left", left: 1252, top: 842, width: 40, height: 106 },
  { name: "arm-right", left: 1292, top: 842, width: 40, height: 106 },
  { name: "leg-left", left: 1348, top: 830, width: 33, height: 114 },
  { name: "leg-right", left: 1381, top: 830, width: 33, height: 114 },
  { name: "foot-left", left: 1422, top: 876, width: 50, height: 62 },
  { name: "foot-right", left: 1472, top: 876, width: 48, height: 62 },
];

/** The head, from the proper character picture: hair to the bottom of the beard (the shirt's neckline shows below it). */
const HEAD = { name: "head", left: 520, top: 45, width: 205, height: 223 };

/** The teal backdrop: flood-filled from the box's edges, plus any clearly teal pixel inside (the character has none). */
async function cut(region, from = sheet) {
  const { data, info } = await sharp(from).extract(region).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const teal = (i) => data[i + 1] - data[i] > 10 && data[i + 2] - data[i] > 4 && Math.max(data[i], data[i + 1], data[i + 2]) > 40;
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
  for (let p = 0; p < w * h; p++) {
    if (bg[p]) {
      data[p * 4 + 3] = 0;
      continue;
    }
    // a soft edge: a pixel next to the backdrop is part see-through
    const x = p % w;
    const n = (x > 0 && bg[p - 1]) + (x < w - 1 && bg[p + 1]) + (p >= w && bg[p - w]) + (p < w * (h - 1) && bg[p + w]);
    if (n >= 2) data[p * 4 + 3] = 110;
    else if (n === 1) data[p * 4 + 3] = 200;
  }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

await mkdir(out, { recursive: true });
{
  const png = await cut({ left: HEAD.left, top: HEAD.top, width: HEAD.width, height: HEAD.height }, character);
  // The cut runs straight across under the beard, leaving square patches of neck either side: round the bottom off to his jaw.
  const w = HEAD.width;
  const h = HEAD.height;
  const jaw = Buffer.from(
    `<svg width="${w}" height="${h}"><rect x="0" y="0" width="${w}" height="${Math.round(h * 0.62)}" fill="#fff"/>` +
      `<ellipse cx="${w / 2}" cy="${Math.round(h * 0.6)}" rx="${Math.round(w * 0.4)}" ry="${Math.round(h * 0.4)}" fill="#fff"/></svg>`,
  );
  const rounded = await sharp(png).composite([{ input: jaw, blend: "dest-in" }]).png().toBuffer();
  const info = await sharp(rounded).trim({ threshold: 1 }).png({ compressionLevel: 9 }).toFile(`${out}/head.png`);
  console.log(`  head.png  ${info.width} × ${info.height}  (from ${character})`);
}
for (const p of PARTS) {
  const png = await cut({ left: p.left, top: p.top, width: p.width, height: p.height });
  const info = await sharp(png).trim({ threshold: 1 }).png({ compressionLevel: 9 }).toFile(`${out}/${p.name}.png`);
  console.log(`  ${p.name}.png  ${info.width} × ${info.height}`);
}
