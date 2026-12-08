// Prepares PhD Radrigan's drawing for the web (Etapa 14.1). The owner's file
// (source/phd-radrigan.svg) holds three PNG layers, the vector blink, open mouth and name badge,
// and its own <style>. This keeps every layer where it is and writes:
//
// - one WebP per PNG layer (lossy, QUALITY below; alpha kept exact), so the browser caches each
//   layer apart and the drawing is not inlined as base64;
// - phd-radrigan.svg: the same structure without the <style>, the title and the ARIA (the app
//   animates it and says who is talking), each <image> pointing at its WebP by file name;
//   #blink and #mouth-open start hidden, as the original <style> left them at rest;
// - lossless PNG copies of the layers in the work folder, for the exact equality test.
//
// One change to the pixels, never visible at rest: the body has a transparent gap behind the
// right hand (the hand's own layer covers it). When the hand moves, that gap would show the page
// through the shirt, so the gap is filled with the shirt around it (fillGap below), only where the
// hand covers it at rest. compare.mjs proves the drawing at rest did not change.
//
//   node prepare.mjs <source.svg> <out dir> <work dir>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

/** WebP quality for the layers: the smallest that keeps the drawing clean (see compare.mjs). */
export const QUALITY = 92;
export const LAYERS = ["body", "arm-left", "arm-right"];

const [source, outDir, workDir] = process.argv.slice(2);
if (!source || !outDir || !workDir) {
  console.error("usage: node prepare.mjs <source.svg> <out dir> <work dir>");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
mkdirSync(workDir, { recursive: true });
let svg = readFileSync(source, "utf8");

const expected = ["avatar", "body", "arm-left", "arm-right", "blink", "mouth-open", "name-badge"];
const ids = [...svg.matchAll(/<g id="([^"]+)"/g)].map((m) => m[1]);
if (ids.join() !== expected.join()) {
  console.error(`unexpected groups ${ids.join()}: this script expects ${expected.join()}`);
  process.exit(1);
}

/** The positions of the layers in the drawing (x, y of each <image>). */
const place = (layer) => {
  const m = svg.match(new RegExp(`<g id="${layer}"><image x="(-?\\d+)" y="(-?\\d+)"`));
  if (!m) throw new Error(`no position for #${layer}`);
  return [Number(m[1]), Number(m[2])];
};

/**
 * Fills the body's gap behind the right hand with the shirt around it. Gap pixels: transparent
 * in the body, between the body's first and last opaque pixel on their row, and covered by the
 * opaque part of the hand at rest. They take, ring by ring from the edge inwards, the average of
 * their already-coloured neighbours; the first ring only from shirt-coloured pixels, so the dark
 * outline does not bleed in.
 */
/** The drawing's solid pixels are not all 255: the shirt sits at 252–254. */
const SOLID = 240;

async function fillGap(bodyPng, armPng, [bx, by], [ax, ay]) {
  const body = await sharp(bodyPng).raw().toBuffer({ resolveWithObject: true });
  const arm = await sharp(armPng).raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = body.info;
  const px = body.data;
  const armAlpha = (x, y) => {
    const u = x + bx - ax;
    const v = y + by - ay;
    if (u < 0 || v < 0 || u >= arm.info.width || v >= arm.info.height) return 0;
    return arm.data[(v * arm.info.width + u) * 4 + 3];
  };
  const gap = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    let first = -1;
    let last = -1;
    for (let x = 0; x < W; x++) {
      if (px[(y * W + x) * 4 + 3] >= 128) {
        if (first < 0) first = x;
        last = x;
      }
    }
    for (let x = first + 1; x < last; x++) {
      if (px[(y * W + x) * 4 + 3] < SOLID && armAlpha(x, y) > 0) gap[y * W + x] = 1;
    }
  }
  // Shirt: light purple (blue and red high, green clearly lower), solid.
  const shirt = (i) => px[i + 3] >= SOLID && px[i + 2] > 150 && px[i] > 110 && px[i + 1] < px[i] - 20 && px[i + 1] < px[i + 2] - 40;
  const known = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (!gap[i] && shirt(i * 4)) known[i] = 1;
  let filled = 0;
  let total = gap.reduce((a, b) => a + b, 0);
  for (let ring = 0; filled < total && ring < 2000; ring++) {
    const next = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!gap[i] || known[i]) continue;
        let r = 0, g = 0, b = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const j = (y + dy) * W + (x + dx);
            if ((dx || dy) && y + dy >= 0 && y + dy < H && x + dx >= 0 && x + dx < W && known[j]) {
              r += px[j * 4]; g += px[j * 4 + 1]; b += px[j * 4 + 2]; n++;
            }
          }
        }
        if (n) next.push([i, r / n, g / n, b / n]);
      }
    }
    if (!next.length) break;
    // A pixel at the gap's edge keeps what it had, laid over the shirt (its anti-aliasing stays).
    for (const [i, r, g, b] of next) {
      const a = px[i * 4 + 3] / 255;
      px[i * 4] = Math.round(px[i * 4] * a + r * (1 - a));
      px[i * 4 + 1] = Math.round(px[i * 4 + 1] * a + g * (1 - a));
      px[i * 4 + 2] = Math.round(px[i * 4 + 2] * a + b * (1 - a));
      px[i * 4 + 3] = 255;
      known[i] = 1;
    }
    filled += next.length;
  }
  if (filled < total) throw new Error(`gap fill reached ${filled} of ${total} pixels`);
  console.log(`#body: filled ${filled} gap pixels behind the right hand with the shirt`);
  return sharp(px, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
}

const pngs = {};
for (const layer of LAYERS) {
  const re = new RegExp(`(<g id="${layer}"><image [^>]*?href=")data:image/png;base64,([^"]+)(")`);
  const m = svg.match(re);
  if (!m) throw new Error(`no PNG layer in #${layer}`);
  pngs[layer] = Buffer.from(m[2], "base64");
}
pngs.body = await fillGap(pngs.body, pngs["arm-right"], place("body"), place("arm-right"));

for (const layer of LAYERS) {
  const re = new RegExp(`(<g id="${layer}"><image [^>]*?href=")data:image/png;base64,([^"]+)(")`);
  const png = pngs[layer];
  writeFileSync(`${workDir}/${layer}.png`, png);
  const webp = await sharp(png).webp({ quality: QUALITY, alphaQuality: 100, effort: 6 }).toBuffer();
  const name = `phd-radrigan-${layer}.webp`;
  writeFileSync(`${outDir}/${name}`, webp);
  svg = svg.replace(re, `$1${name}$3`);
  console.log(`#${layer}: PNG ${png.length} bytes -> ${name} ${webp.length} bytes`);
}

svg = svg
  .replace(/<title>[\s\S]*?<\/title>/, "")
  .replace(/<style>[\s\S]*?<\/style>/, "")
  .replace(/\s(role|aria-label|data-state)="[^"]*"/g, "")
  .replace('<g id="blink">', '<g id="blink" opacity="0">')
  .replace('<g id="mouth-open">', '<g id="mouth-open" opacity="0">')
  .replace(/>\s+</g, "><");
writeFileSync(`${outDir}/phd-radrigan.svg`, `${svg.trim()}\n`);
console.log(`phd-radrigan.svg: ${Buffer.byteLength(svg)} bytes`);
