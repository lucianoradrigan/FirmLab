// R.6: the ESP32-S3 and NUCLEO boards are drawn in code (esp32-scene.ts, nucleo-scene.ts). This
// exports the scene the viewer actually draws, from the clone's own page, to a GLB in FirmLab's
// board frame (mm, the PCB's centre, its top at y = 0), ready for scripts/redisenar.py:
//   - each part's meshes under a node part:<id> (found by lighting each callout and seeing which
//     meshes glow; the LED that always glows is its LED part), the PCB as part:pcb, the rest under part:board;
//   - an anchor:<id> node per callout at its board.json anchor (mm), with extras.lights;
//   - materials as MeshStandardMaterial named by their sRGB colour, textures (silkscreen) kept;
//   - no ink outlines, glows, waves or shadow (the viewer's own decorations).
// Light theme (the tokens of light mode). Runs in the Playwright image:
//   node exportar-dibujo.mjs <base url> <board id> <out.glb>
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(`${process.cwd()}/`)("playwright");
const [base, id, out] = process.argv.slice(2);

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", colorScheme: "light" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}/?lang=en#/boards/${id}?board=${id}`, { waitUntil: "networkidle" });
const canvas = page.locator("[class*='explorer'] canvas").first();
await canvas.scrollIntoViewIfNeeded();
await page.waitForFunction(() => [...document.querySelectorAll(".stage-hotspot")].some((n) => n.style.opacity === "1"), null, { timeout: 90000 });
await page.waitForTimeout(800);

/** Meshes glowing now: uuid list. */
const glowing = () =>
  canvas.evaluate((c) => {
    const out = [];
    c.fmStage.scene.traverse((o) => {
      const ms = o.isMesh ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      if (ms.some((m) => m.emissive && m.emissiveIntensity > 0.01 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01)) out.push(o.uuid);
    });
    return out;
  });

const baseline = new Set(await glowing());
const cards = page.locator("ol[class*='cards'] > li button");
const count = await cards.count();
const byPart = {};
for (let i = 0; i < count; i++) {
  await cards.nth(i).click();
  await page.waitForTimeout(500);
  const now = (await glowing()).filter((u) => !baseline.has(u));
  byPart[i] = now;
  await cards.nth(i).click();
  await page.waitForTimeout(300);
}

const board = JSON.parse(readFileSync(`/w/vendor/firmlab/packs/boards/${id}/board.json`, "utf8"));
const parts = board.parts.map((p, i) => ({ id: p.id, anchor: p.anchor, meshes: byPart[i] ?? [] }));
// The part whose callout lights no mesh of its own is the always-glowing LED (rgb, user-led).
const empty = parts.filter((p) => !p.meshes.length);
if (empty.length === 1) empty[0].meshes = [...baseline];
const still = parts.filter((p) => !p.meshes.length).map((p) => p.id);
if (still.length) throw new Error(`no meshes found for ${still.join(", ")}: run again`);

const b64 = await canvas.evaluate(
  async (c, { parts, width, height }) => {
    const THREE = await import("/node_modules/.vite/deps/three.js");
    const { GLTFExporter } = await import("/node_modules/three/examples/jsm/exporters/GLTFExporter.js");
    const scene = c.fmStage.scene;
    scene.updateMatrixWorld(true);
    // The board: the scene's group with the most meshes (not the lights or the floor's shadow).
    const count = (o) => {
      let n = 0;
      o.traverse((x) => (n += x.isMesh ? 1 : 0));
      return n;
    };
    const root = scene.children.filter((o) => o.isGroup).sort((a, b) => count(b) - count(a))[0];
    const mm = new THREE.Matrix4().makeScale(10, 10, 10);
    const mats = new Map();
    const glowing = new Set(parts.flatMap((p) => p.meshes));
    const ledUuids = new Set(parts.filter((p) => p.meshes.length).flatMap((p) => p.meshes));
    void ledUuids;
    const convert = (m, led) => {
      const key = `${m.uuid}:${led}`;
      if (mats.has(key)) return mats.get(key);
      const hex = `#${m.color ? m.color.getHexString() : "808080"}`;
      const s = new THREE.MeshStandardMaterial({
        name: hex,
        color: m.color ? m.color.clone() : new THREE.Color(0x808080),
        map: m.map ?? null,
        metalness: 0,
        roughness: 0.6,
        transparent: false,
      });
      if (led && m.emissive) {
        s.emissive = m.color.clone();
        s.emissiveIntensity = 0.3;
      }
      mats.set(key, s);
      return s;
    };
    const out = new THREE.Group();
    out.name = "board";
    const groups = new Map();
    const group = (name) => {
      if (!groups.has(name)) {
        const g = new THREE.Group();
        g.name = name;
        groups.set(name, g);
        out.add(g);
      }
      return groups.get(name);
    };
    const partOf = new Map();
    for (const p of parts) for (const u of p.meshes) partOf.set(u, p.id);
    const skipped = [];
    const hits = {};
    let pcb = null;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      // The viewer's decorations: transparent waves and glows.
      if (list.some((m) => m.transparent && m.opacity < 0.95) || list.some((m) => m.blending === THREE.AdditiveBlending)) {
        skipped.push(`${o.geometry.type}:${partOf.get(o.uuid) ?? "-"}`);
        return;
      }
      const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(mm, o.matrixWorld));
      const led = !partOf.has(o.uuid) ? false : parts.some((p) => p.meshes.includes(o.uuid) && !p.anchor) || false;
      const isLed = glowing.has(o.uuid) && list.some((m) => m.emissive && m.emissiveIntensity > 0.01);
      const mesh = new THREE.Mesh(geo, Array.isArray(o.material) ? list.map((m) => convert(m, isLed)) : convert(list[0], isLed));
      void led;
      geo.computeBoundingBox();
      const size = geo.boundingBox.getSize(new THREE.Vector3());
      // The PCB: the box as long and wide as the board.
      if (!pcb && o.geometry.type === "BoxGeometry" && Math.abs(size.x - width) < 1 && Math.abs(size.z - height) < 1) {
        pcb = mesh;
        if (partOf.has(o.uuid)) hits[`pcb<-${partOf.get(o.uuid)}`] = 1;
        mesh.name = "part:pcb";
        out.add(mesh);
        return;
      }
      if (partOf.has(o.uuid)) hits[partOf.get(o.uuid)] = (hits[partOf.get(o.uuid)] ?? 0) + 1;
      group(partOf.has(o.uuid) ? `part:${partOf.get(o.uuid)}` : "part:board").add(mesh);
    });
    for (const p of parts) {
      const a = new THREE.Object3D();
      a.name = `anchor:${p.id}`;
      a.position.fromArray(p.anchor);
      a.userData = { lights: [`part:${p.id}`] };
      out.add(a);
    }
    const glb = await new GLTFExporter().parseAsync(out, { binary: true });
    const bytes = new Uint8Array(glb);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { glb: btoa(bin), skipped, hits, pcb: !!pcb, groups: [...groups.keys()] };
  },
  { parts, width: board.dimensions.width, height: board.dimensions.height },
);
writeFileSync(out, Buffer.from(b64.glb, "base64"));
console.log(`exportado ${out}: pcb=${b64.pcb}, grupos=${b64.groups.join(",")}, omitidos=${b64.skipped.join(",")}, por parte=${JSON.stringify(b64.hits)}, errores=${errors.length}`);
writeFileSync(`${out}.parts.json`, JSON.stringify({ parts, baseline: [...baseline], errors, skipped: b64.skipped }, null, 1));
await browser.close();
