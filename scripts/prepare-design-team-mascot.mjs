// Makes the Design Team's mascot illustration (src/components/mascot/DesignTeamIllustration.tsx) blend into the page: the supplied
// artwork has a flat pale-lavender backdrop; this removes only that backdrop (the lavender connected to the picture's edges) and keeps
// everything else exactly as drawn (the mascot, laptop, plant, mug, swatches and the blue waves). Edge pixels are colour-unmixed against
// the backdrop so outlines stay smooth on any page colour.
//
// His head is also drawn a little bigger (HEAD_SCALE), so his face reads at the size the page shows him.
//
// Three files, all the same 1255 × 316 canvas, so they line up exactly:
//   design-team-mascot.webp        the whole picture (shown until the layers below have loaded, and as the fallback)
//   design-team-mascot-body.webp   everything but his head, with the space behind the head filled in (backdrop / wave)
//   design-team-mascot-head.webp   his head alone (hair, face, spectacles, beard), so it can tilt about his neck
// Drawn together, body + head give the whole picture.
//
//   node scripts/prepare-design-team-mascot.mjs [photos/Mascott.webp]
import sharp from "sharp";

const from = process.argv[2] ?? "photos/Mascott.webp";
const out = "public/mascot/design-team-mascot.webp";
const outBody = "public/mascot/design-team-mascot-body.webp";
const outHead = "public/mascot/design-team-mascot-head.webp";
const BG = [237, 239, 253];

// ── 1. A bigger head: his head (hair, face, beard) is cut out, scaled up about the top of his hair (so he stays clear of the top bar)
// and put back; the chin comes down a little over his collar. The old head is painted over with what was beside it first, so it never
// shows through the curls.
const HEAD_SCALE = 1.2;
const HEAD = { x0: 750, x1: 936, y0: 4, y1: 188 }; // the box around his head in the artwork
const ANCHOR = { x: 842, y: 5, toY: 2 }; // the top of his hair, centre (and where it goes)
const NECK_Y = 168;
const OVAL = { cx: 842, cy: 92, rx: 92, ry: 96 }; // his head lies inside this oval // below this, only the beard belongs to the head (the rest is collar, neck and shirt)
const src = await sharp(from).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = src.info;
const data = src.data;
let plate; // the picture with his head painted out (the body layer, before the backdrop goes)
const headA = new Float32Array(w * h); // where the (bigger) head is, 0..1, on the whole canvas
{
  const bw = HEAD.x1 - HEAD.x0, bh = HEAD.y1 - HEAD.y0;
  const at = (x, y) => (y * w + x) * 3;
  const backdropLike = (i) => {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    return b >= 225 && b - r >= 9 && g - r >= -3; // the lavender backdrop and the light-blue wave
  };
  const mask = new Float32Array(bw * bh);
  for (let y = HEAD.y0; y < HEAD.y1; y++)
    for (let x = HEAD.x0; x < HEAD.x1; x++) {
      const i = at(x, y);
      const lum = 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
      const inOval = ((x - OVAL.cx) / OVAL.rx) ** 2 + ((y - OVAL.cy) / OVAL.ry) ** 2 <= 1; // not the chair or his shoulders
      const inHead = inOval && (y < NECK_Y ? !backdropLike(i) : lum < 120); // below the neck line: the beard only
      mask[(y - HEAD.y0) * bw + (x - HEAD.x0)] = inHead ? 1 : 0;
    }
  // Holes inside the head (highlights on the glasses, a light patch in the beard) belong to it: only gaps open to the outside stay out.
  {
    const out = new Uint8Array(bw * bh);
    const st = [];
    for (let x = 0; x < bw; x++) st.push(x, (bh - 1) * bw + x);
    for (let y = 0; y < bh; y++) st.push(y * bw, y * bw + bw - 1);
    while (st.length) {
      const p = st.pop();
      if (out[p] || mask[p]) continue;
      out[p] = 1;
      const x = p % bw;
      if (x > 0) st.push(p - 1);
      if (x < bw - 1) st.push(p + 1);
      if (p >= bw) st.push(p - bw);
      if (p < bw * (bh - 1)) st.push(p + bw);
    }
    for (let p = 0; p < bw * bh; p++) if (!out[p]) mask[p] = 1;
  }
  // Soft 1px edge.
  const soft = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue;
          s += mask[yy * bw + xx] * (dx || dy ? 1 : 4);
          n += dx || dy ? 1 : 4;
        }
      soft[y * bw + x] = mask[y * bw + x] ? Math.max(0.5, s / n) : s / n > 0.5 ? s / n * 0.6 : 0;
    }
  const head = Buffer.alloc(bw * bh * 4);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const i = at(x + HEAD.x0, y + HEAD.y0), o = (y * bw + x) * 4;
      head[o] = data[i]; head[o + 1] = data[i + 1]; head[o + 2] = data[i + 2]; head[o + 3] = Math.round(soft[y * bw + x] * 255);
    }
  // Paint the old head over with what was beside it in the same row (outwards from his centre): backdrop or wave.
  for (let y = HEAD.y0; y < NECK_Y; y++)
    for (let x = HEAD.x0; x < HEAD.x1; x++) {
      if (!mask[(y - HEAD.y0) * bw + (x - HEAD.x0)]) continue;
      const step = x < ANCHOR.x ? -1 : 1;
      let xx = x;
      while (xx > HEAD.x0 && xx < HEAD.x1 - 1 && mask[(y - HEAD.y0) * bw + (xx - HEAD.x0)]) xx += step;
      const j = at(xx, y), i = at(x, y);
      data[i] = data[j]; data[i + 1] = data[j + 1]; data[i + 2] = data[j + 2];
    }
  plate = Buffer.from(data);
  const sw = Math.round(bw * HEAD_SCALE), sh = Math.round(bh * HEAD_SCALE);
  const big = await sharp(head, { raw: { width: bw, height: bh, channels: 4 } }).resize(sw, sh, { kernel: "lanczos3" }).raw().toBuffer();
  const left = Math.round(ANCHOR.x - (ANCHOR.x - HEAD.x0) * HEAD_SCALE);
  const top = Math.round(ANCHOR.toY + (HEAD.y0 - ANCHOR.y) * HEAD_SCALE);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const X = x + left, Y = y + top;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const o = (y * sw + x) * 4, a = big[o + 3] / 255, i = at(X, Y);
      if (!a) continue;
      headA[Y * w + X] = a;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(big[o + c] * a + data[i + c] * (1 - a));
    }
}

// ── 2. The backdrop goes.
// The backdrop and the waves' soft, pale gradients are bluish (blue clearly above red); the shirt, mug and laptop are neutral whites or
// darker, so the fill never reaches into them.
function removeBackdrop(data) {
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
  return { rgba, cleared };
}

const save = (buf, file) => sharp(buf, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 92, alphaQuality: 100, effort: 6, smartSubsample: true }).toFile(file);
const whole = removeBackdrop(data);
const res = await save(whole.rgba, out);
console.log(`${out}  ${res.width} × ${res.height}  ${(res.size / 1024).toFixed(0)} KB, backdrop pixels cleared: ${whole.cleared} of ${w * h}`);
// The head layer: the whole picture where his head is (its soft edge kept), nothing elsewhere.
const head = Buffer.from(whole.rgba);
for (let p = 0; p < w * h; p++) head[p * 4 + 3] = Math.round(head[p * 4 + 3] * headA[p]);
const body = removeBackdrop(plate).rgba;
for (const [buf, file] of [[body, outBody], [head, outHead]]) {
  const r = await save(buf, file);
  console.log(`${file}  ${r.width} × ${r.height}  ${(r.size / 1024).toFixed(0)} KB`);
}
