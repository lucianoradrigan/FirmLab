// Visual equality of two SVGs (Etapa 13.10): renders both in Chromium at several widths and
// compares them pixel by pixel. A pixel counts as different when a channel moves more than
// CHANNEL_TOLERANCE out of 255; the drawing passes when, at every width, at most MAX_SHARE of the
// pixels differ. That minimal margin is anti-aliasing where outlines that touched now sit in
// different groups (a few dozen pixels of a full-size render); a changed drawing differs in
// tens of thousands.
//
//   node compare.mjs <before.svg> <after.svg>
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const WIDTHS = [200, 656, 1312];
const CHANNEL_TOLERANCE = 8;
const MAX_SHARE = 0.0001;

const [before, after] = process.argv.slice(2);
if (!before || !after) {
  console.error("usage: node compare.mjs <before.svg> <after.svg>");
  process.exit(2);
}
const dataUrl = (file) => `data:image/svg+xml;base64,${readFileSync(file).toString("base64")}`;

const browser = await chromium.launch();
const page = await browser.newPage();
let failed = false;
for (const width of WIDTHS) {
  const result = await page.evaluate(
    async ({ a, b, width, tolerance }) => {
      const load = (src) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const height = Math.round((ia.naturalHeight / ia.naturalWidth) * width);
      const pixels = (img) => {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        return ctx.getImageData(0, 0, width, height).data;
      };
      const pa = pixels(ia);
      const pb = pixels(ib);
      let different = 0;
      let worst = 0;
      for (let i = 0; i < pa.length; i += 4) {
        const d = Math.max(
          Math.abs(pa[i] - pb[i]),
          Math.abs(pa[i + 1] - pb[i + 1]),
          Math.abs(pa[i + 2] - pb[i + 2]),
          Math.abs(pa[i + 3] - pb[i + 3]),
        );
        worst = Math.max(worst, d);
        if (d > tolerance) different += 1;
      }
      return { height, different, worst };
    },
    { a: dataUrl(before), b: dataUrl(after), width, tolerance: CHANNEL_TOLERANCE },
  );
  const share = result.different / (width * result.height);
  console.log(`${width}×${result.height}: ${result.different} different pixels (${(share * 100).toFixed(4)} %, largest channel change ${result.worst})`);
  if (share > MAX_SHARE) failed = true;
}
await browser.close();
console.log(failed ? "FAIL: the drawing changed" : "OK: same drawing");
process.exit(failed ? 1 : 0);
