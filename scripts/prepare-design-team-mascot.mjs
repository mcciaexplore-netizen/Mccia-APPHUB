// Makes the Design Team's mascot illustration (src/components/mascot/DesignTeamIllustration.tsx) blend into the page: the supplied
// artwork has a flat pale-lavender backdrop; this removes only that backdrop (the lavender connected to the picture's edges) and keeps
// everything else exactly as drawn (the mascot, laptop, plant, mug, swatches and the blue waves). Edge pixels are colour-unmixed against
// the backdrop so outlines stay smooth on any page colour.
//
//   node scripts/prepare-design-team-mascot.mjs [photos/Mascott.webp]
import sharp from "sharp";

const from = process.argv[2] ?? "photos/Mascott.webp";
const out = "public/mascot/design-team-mascot.webp";
const BG = [237, 239, 253];

const { data, info } = await sharp(from).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
// The backdrop and the waves' soft, pale gradients are bluish (blue clearly above red); the shirt, mug and laptop are neutral whites or
// darker, so the fill never reaches into them.
const px = (p) => [data[p * 3], data[p * 3 + 1], data[p * 3 + 2]];
const dist = (c) => Math.hypot(c[0] - BG[0], c[1] - BG[1], c[2] - BG[2]);
const bluish = (p) => {
  const [r, g, b] = px(p);
  return b >= 225 && b - r >= 9 && b - r <= 70 && g - r >= -3;
};
const reach = new Uint8Array(w * h);
const stack = [];
for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
while (stack.length) {
  const p = stack.pop();
  if (reach[p] || !bluish(p)) continue;
  reach[p] = 1;
  const x = p % w;
  if (x > 0) stack.push(p - 1);
  if (x < w - 1) stack.push(p + 1);
  if (p >= w) stack.push(p - w);
  if (p < w * (h - 1)) stack.push(p + w);
}
// Opacity from how far a reached pixel is from the backdrop colour: the backdrop goes, its pale gradients fade softly, the waves'
// solid blue (and anything else) stays fully opaque. Partly clear pixels are colour-unmixed so they look as drawn on the page.
const NEAR = 5, FAR = 42;
const rgba = Buffer.alloc(w * h * 4);
let cleared = 0;
for (let p = 0; p < w * h; p++) {
  const c = px(p);
  let a = 1;
  if (reach[p]) {
    const t = Math.min(1, Math.max(0, (dist(c) - NEAR) / (FAR - NEAR)));
    a = t * t * (3 - 2 * t);
    // The artwork's outermost 2px (top and sides) carry a slightly darker scan line: backdrop, clear it.
    const x = p % w, y = (p / w) | 0;
    if (y < 2 || x < 2 || x >= w - 2) a = 0;
    if (a === 0) cleared++;
    else for (let i = 0; i < 3; i++) c[i] = Math.max(0, Math.min(255, Math.round((c[i] - (1 - a) * BG[i]) / a)));
  }
  rgba[p * 4] = c[0]; rgba[p * 4 + 1] = c[1]; rgba[p * 4 + 2] = c[2]; rgba[p * 4 + 3] = Math.round(a * 255);
}
const res = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
  .webp({ quality: 92, alphaQuality: 100, effort: 6, smartSubsample: true })
  .toFile(out);
console.log(`${out}  ${res.width} × ${res.height}  ${(res.size / 1024).toFixed(0)} KB, backdrop pixels cleared: ${cleared} of ${w * h}`);
