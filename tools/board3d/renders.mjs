// Pictures of each board's 3D model, for the home page (apps/web/src/assets/board-renders/<id>.webp).
// tools/board3d/renders.sh runs it in the Playwright image against a running guide, then
// renders.py trims and converts the pictures. Playwright is resolved from the working directory
// (the wrapper installs it there), not from the repository, which does not depend on it.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

/** @type {typeof import("playwright")} */
const { chromium } = createRequire(`${process.cwd()}/`)("playwright");

// Board ids after the folder render only those (a board just added); without them, every course board.
const [base = "http://localhost:5180", out = ".cache/renders", ...only] = process.argv.slice(2);
const ALL = ["arduino-uno-r3", "esp32-s3-devkitc1", "esp32-s3-wroom-1", "im-v2", "nucleo-g474re", "raspberry-pi-5", "raspberry-pi-zero-2w"];
const BOARDS = only.length ? only : ALL;
mkdirSync(out, { recursive: true });

const SCALE = 2;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const context = await browser.newContext({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: SCALE, reducedMotion: "reduce" });
// Etapa 19.5: the studio light, whatever renders it (in software, "auto" would pick the basic one).
await context.addInitScript(() => localStorage.setItem("firmlab-quality-3d", '"high"'));
for (const id of BOARDS) {
  // A page each: the style added below must not carry over (a new hash keeps the same document).
  const page = await context.newPage();
  // Etapa 14.7: the explorer lives on each board's page since the Etapa 13 labs redesign.
  // Etapa 21.6: ?render makes the explorer (development builds) hand over its camera and points.
  await page.goto(`${base}/?lang=en#/boards/${id}?board=${id}&render`, { waitUntil: "networkidle" });
  const stage = page.locator("[class*='explorer'] canvas").first();
  await stage.scrollIntoViewIfNeeded();
  // A GLB model is ready when its callouts are placed (they wait for the model).
  await page.waitForFunction(() => [...document.querySelectorAll(".stage-hotspot")].some((n) => n.style.opacity === "1"), null, { timeout: 60000 });
  // One step back, so the whole board fits (the explorer frames it tightly beside its callouts).
  await page.getByRole("button", { name: "Zoom out" }).first().click();
  // The model only, on nothing: no callouts, leaders, toolbar or hint, no page or stage background.
  await page.addStyleTag({
    content: `.stage-hotspot, .stage-leaders, [class*='labels'], [class*='tools'], [class*='hint'] { visibility: hidden !important; }
      *, *::before, *::after { background: transparent !important; box-shadow: none !important; border-color: transparent !important; }`,
  });
  await page.waitForTimeout(1500);
  // The canvas's box, clipped from the page: an element screenshot waits for a "stable" box, which
  // a slow stage (a large model in software with the studio light) may never give.
  const box = await stage.boundingBox();
  if (!box) throw new Error(`${id}: no stage on screen`);
  // Etapa 21.6: the camera and the points as the picture is taken, for still-points.ts («mínima»).
  const snapshot = await page.evaluate(() => window.__firmlabStill?.() ?? null);
  if (snapshot) writeFileSync(`${out}/${id}.camera.json`, JSON.stringify({ ...snapshot, scale: SCALE }));
  else console.warn(`${id}: no camera from the page (is it a development build?)`);
  await page.screenshot({ path: `${out}/${id}.png`, omitBackground: true, clip: box, timeout: 240000 });
  console.log(id);
  await page.close();
}
await browser.close();
