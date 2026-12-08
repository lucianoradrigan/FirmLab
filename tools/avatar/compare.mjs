// Checks PhD Radrigan's web drawing against the owner's file (Etapa 14.1), in Chromium:
//
// 1. Equality at rest. The composition (phd-radrigan.svg with its layers) must render like the
//    original SVG with its own animations stopped. With the lossless PNG layers it must pass the
//    Etapa 13 tolerance: a pixel differs when a channel moves more than CHANNEL_TOLERANCE of 255,
//    and at most MAX_SHARE of the pixels may differ. With the WebP layers the app ships, lossy
//    encoding moves many pixels a little, so that render is held to MIN_PSNR instead (and the
//    numbers are printed). Scaled down, the original lets the page show through the right hand's
//    anti-aliased edge (the gap behind it); the filled gap shows shirt there instead. Pixels that
//    were see-through in the original (alpha under 250) and are more opaque now are that fix, not
//    a change, and are counted apart as "edge fixed".
// 2. Holes. The body has a transparent gap behind the right hand. Each hand is rendered at the
//    extremes of avatar-limits.json; a pixel that was opaque at rest, lies between the body's
//    first and last opaque pixel on its row, and turns transparent is a hole. More than MAX_HOLE
//    of them fails.
// 3. The bust thumbnail (the floating button's first frame, before the layers load).
//
//   node compare.mjs <source.svg> <web dir> <work dir> <limits.json>
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import sharp from "sharp";

const WIDTHS = [340, 680, 1360];
const CHANNEL_TOLERANCE = 8;
const MAX_SHARE = 0.0001;
const MIN_PSNR = 40;
const MAX_HOLE = 0;
/** The bust: the head, the shoulders and the waving hand (drawing units). */
export const BUST = [-24, -24, 1360, 1000];

const [source, webDir, workDir, limitsFile] = process.argv.slice(2);
if (!source || !webDir || !workDir || !limitsFile) {
  console.error("usage: node compare.mjs <source.svg> <web dir> <work dir> <limits.json>");
  process.exit(2);
}
const limits = JSON.parse(readFileSync(limitsFile, "utf8"));
const b64 = (file) => readFileSync(file).toString("base64");
const original = readFileSync(source, "utf8").replace("</style>", "*{animation:none!important}</style>");
const template = readFileSync(`${webDir}/phd-radrigan.svg`, "utf8");
const compose = (kind, edit = (s) => s) =>
  edit(
    template.replace(/href="phd-radrigan-([a-z-]+)\.webp"/g, (_, layer) =>
      kind === "png"
        ? `href="data:image/png;base64,${b64(`${workDir}/${layer}.png`)}"`
        : `href="data:image/webp;base64,${b64(`${webDir}/phd-radrigan-${layer}.webp`)}"`,
    ),
  );
const url = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

const browser = await chromium.launch();
const page = await browser.newPage();
/** RGBA pixels of an SVG drawn at a width, on a transparent canvas. */
const render = (svg, width, viewBox) =>
  page.evaluate(
    async ({ src, width, viewBox }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const [x, y, w, h] = viewBox ?? [-24, -24, 1360, 1247];
      const height = Math.round((width * h) / w);
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext("2d");
      const scale = width / w;
      ctx.drawImage(img, (-24 - x) * scale, (-24 - y) * scale, 1360 * scale, 1247 * scale);
      return { width, height, data: Array.from(ctx.getImageData(0, 0, width, height).data) };
    },
    { src: url(svg), width, viewBox },
  );

let failed = false;
const say = (ok, text) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
  if (!ok) failed = true;
};

// 1. Equality at rest.
for (const width of WIDTHS) {
  const a = await render(original, width);
  for (const kind of ["png", "webp"]) {
    const b = await render(compose(kind), width);
    let different = 0;
    let fixed = 0;
    let worst = 0;
    let squared = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      // Premultiplied: a colour under almost no alpha cannot be seen, whatever its value.
      let w = 0;
      for (let c = 0; c < 4; c++) {
        const pa = c === 3 ? a.data[i + 3] : (a.data[i + c] * a.data[i + 3]) / 255;
        const pb = c === 3 ? b.data[i + 3] : (b.data[i + c] * b.data[i + 3]) / 255;
        const d = Math.abs(pa - pb);
        squared += d * d;
        w = Math.max(w, d);
      }
      if (w > CHANNEL_TOLERANCE && a.data[i + 3] < 250 && b.data[i + 3] > a.data[i + 3]) {
        fixed++;
        continue;
      }
      worst = Math.max(worst, w);
      if (w > CHANNEL_TOLERANCE) different++;
    }
    const share = different / (a.width * a.height);
    const mse = squared / a.data.length;
    const psnr = mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
    const text = `${kind} ${width}px: ${different} pixels differ (${(share * 100).toFixed(4)} %), largest change ${worst.toFixed(0)}, edge fixed ${fixed}, PSNR ${psnr.toFixed(1)} dB`;
    say(kind === "png" ? share <= MAX_SHARE : psnr >= MIN_PSNR, text);
  }
}

// 2. Holes at the extremes of each hand.
const WIDTH = 680;
const rest = await render(compose("png"), WIDTH);
const bodyOnly = await render(
  compose("png", (s) => s.replace(/<g id="(arm-left|arm-right)">/g, '<g id="$1" opacity="0">')),
  WIDTH,
);
const opaque = (img, i) => img.data[i * 4 + 3] >= 128;
const spans = [];
for (let y = 0; y < bodyOnly.height; y++) {
  let first = -1;
  let last = -1;
  for (let x = 0; x < bodyOnly.width; x++) {
    if (opaque(bodyOnly, y * bodyOnly.width + x)) {
      if (first < 0) first = x;
      last = x;
    }
  }
  spans.push([first, last]);
}
for (const [arm, limit] of Object.entries(limits)) {
  if (arm.startsWith("$")) continue;
  const [ox, oy] = limit.origin;
  for (const deg of limit.rotate) {
    for (const ty of limit.translateY) {
      const moved = await render(
        compose("png", (s) =>
          s.replace(`<g id="${arm}">`, `<g id="${arm}" transform="translate(0 ${ty}) rotate(${deg} ${ox} ${oy})">`),
        ),
        WIDTH,
      );
      let holes = 0;
      for (let y = 0; y < moved.height; y++) {
        const [first, last] = spans[y];
        for (let x = Math.max(first, 0); x <= last; x++) {
          const i = y * moved.width + x;
          if (opaque(rest, i) && !opaque(moved, i)) holes++;
        }
      }
      say(holes <= MAX_HOLE, `#${arm} rotate ${deg}° translateY ${ty}: ${holes} hole pixels`);
    }
  }
}

// 3. The bust thumbnail, at twice the button's largest size.
const bust = await render(compose("webp"), 192, BUST);
const thumb = await sharp(Buffer.from(bust.data), { raw: { width: bust.width, height: bust.height, channels: 4 } })
  .webp({ quality: 90, alphaQuality: 100, effort: 6 })
  .toBuffer();
writeFileSync(`${webDir}/phd-radrigan-bust.webp`, thumb);
console.log(`phd-radrigan-bust.webp: ${bust.width}×${bust.height}, ${thumb.length} bytes`);

await browser.close();
if (failed) {
  console.error("the web drawing does not match the owner's file");
  process.exit(1);
}
console.log("OK");
