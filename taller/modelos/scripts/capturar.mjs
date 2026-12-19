// Before/after pictures in FirmLab's own 3D viewer (the clone served by vite, with the capture hook
// of scripts/clon-captura.patch), from the fixed views of estilo/angulos.json, light and dark.
// Also measures the frames per second of the software renderer (SwiftShader) with the board turning.
//   node capturar.mjs <base url> <out dir> <board ids,…> [themes=light,dark] [views=iso,frontal,chip,abajo]
// Runs in the Playwright image (scripts/capturar.sh); writes <out>/<id>-<view>-<theme>.jpg and <out>/fps.json.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(`${process.cwd()}/`)("playwright");
const [base, out, ids, themesArg = "light,dark", viewsArg = "iso,frontal,chip,abajo", fpsArg = "fps"] = process.argv.slice(2);
const angles = JSON.parse(readFileSync(new URL("../estilo/angulos.json", import.meta.url), "utf8"));
mkdirSync(out, { recursive: true });
const fpsFile = `${out}/fps.json`;
const fps = existsSync(fpsFile) ? JSON.parse(readFileSync(fpsFile, "utf8")) : {};
const errors = [];

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const theme of themesArg.split(",")) {
  const context = await browser.newContext({ viewport: angles.viewport, deviceScaleFactor: 1, reducedMotion: "reduce", colorScheme: theme });
  for (const id of ids.split(",")) {
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(`${id} ${theme}: ${e}`));
    page.on("console", (m) => m.type() === "error" && errors.push(`${id} ${theme}: ${m.text()}`));
    await page.goto(`${base}/?lang=es#/boards/${id}?board=${id}`, { waitUntil: "networkidle" });
    const canvas = page.locator("[class*='explorer'] canvas").first();
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll(".stage-hotspot")].some((n) => n.style.opacity === "1"), null, { timeout: 90000 });
    await page.addStyleTag({
      content: ".stage-hotspot, .stage-leaders, [class*='labels'], [class*='tools'], [class*='hint'] { visibility: hidden !important; }",
    });
    const b = angles.boards[id];
    for (const name of viewsArg.split(",")) {
      const v = angles.views[name];
      const t = v.target === "chip" ? b.chip.map((mm) => mm / 10) : [0, 0, 0];
      const radius = (v.factor * b.side) / 10;
      await canvas.evaluate((c, a) => c.fmAim(...a), [t[0], t[1], t[2], v.az, v.el, radius]);
      await page.waitForTimeout(1500);
      // The canvas's box, clipped from the page: an element screenshot waits for a "stable" box,
      // which a stage that keeps resizing its overlay may never give.
      const box = await canvas.boundingBox();
      await page.screenshot({ path: `${out}/${id}-${name}-${theme}.jpg`, type: "jpeg", quality: 88, clip: box, timeout: 240000 });
    }
    if (fpsArg === "fps" && theme === themesArg.split(",")[0]) {
      // Frames drawn in 6 s while the board turns (the stage only draws while it moves).
      fps[id] = await canvas.evaluate(async (c, side) => {
        const s = c.fmStage;
        c.fmAim(0, 0, 0, 0.7, 0.62, (2.3 * side) / 10);
        let frames = 0;
        const tick = s.tick.bind(s);
        s.tick = (n, dt) => {
          frames++;
          s.view.az += 0.02;
          tick(n, dt);
        };
        await new Promise((r) => setTimeout(r, 6000));
        s.tick = tick;
        return Math.round((frames / 6) * 10) / 10;
      }, b.side);
    }
    console.log(id, theme, fps[id] ?? "");
    await page.close();
  }
  await context.close();
}
await browser.close();
writeFileSync(fpsFile, JSON.stringify(fps, null, 2));
writeFileSync(`${out}/errores.json`, JSON.stringify(errors, null, 2));
console.log("errors", errors.length);
