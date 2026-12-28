// The screenshots of the user guide (tools/guia/README.md), from a running platform: a clean
// profile, in Spanish, 1280×800 at 1.5×. Writes .cache/guia/<name>.jpg. Run by armar.sh.
import { mkdirSync } from "node:fs";
import { chromium } from "../videos/node_modules/playwright-core/index.mjs";

const base = process.env.GUIA_URL ?? "http://127.0.0.1:5180";
const out = ".cache/guia";
const only = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errors = [];

async function abrir(ruta, espera = 3500) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, locale: "es-CL", colorScheme: "light", serviceWorkers: "block" });
  const p = await c.newPage();
  p.setDefaultTimeout(45000);
  await p.goto(`${base}/?lang=es#${ruta}`, { waitUntil: "load" });
  await p.addStyleTag({ content: ".tsqd-parent-container,[aria-label='Open Tanstack query devtools'],vite-error-overlay{display:none!important}" });
  await p.waitForTimeout(espera);
  return p;
}
const h = (p, name) => p.getByRole("heading", { name }).first();
/** Puts the element `top` px under the top of the window. */
const arriba = async (p, loc, top = 90) => {
  await loc.waitFor();
  // twice: what loads on the way down moves the page
  for (const wait of [1500, 700]) {
    await loc.evaluate((e, t) => window.scrollTo({ top: e.getBoundingClientRect().top + scrollY - t, behavior: "instant" }), top);
    await p.waitForTimeout(wait);
  }
};
/** `sinTutor` hides the floating buttons, which would cover what the picture is about. */
const foto = async (p, name, { alto = 800, y = 0, sinTutor = true } = {}) => {
  if (sinTutor) await p.evaluate(() => {
    for (const e of document.querySelectorAll("body *")) {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      if (s.position === "fixed" && r.width < 330 && r.height < 160 && r.top > 560) e.style.visibility = "hidden";
    }
  });
  await p.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 82, clip: { x: 0, y, width: 1280, height: alto } });
};
const correr = async (p) => {
  await p.getByRole("button", { name: /^Compilar y ejecutar/ }).first().click();
  await p.getByText(/^Corriendo en /).first().waitFor({ timeout: 90000 });
};
const simple = (ruta, name, o) => [name, async () => foto(await abrir(ruta), name, o)];
// under the header, which `barra` already shows
const cuerpo = { y: 196, alto: 604 };
const B = "board=esp32-s3-devkitc1";

const shots = [
  simple("/inicio", "portada", { sinTutor: false }),
  ["barra", async () => foto(await abrir(`/lessons?${B}`), "barra", { alto: 245 })],
  simple(`/lessons?${B}`, "labs", cuerpo),
  ["catalogo", async () => { const p = await abrir(`/lessons/guided?${B}`); await arriba(p, h(p, /^Todos los laboratorios/i), 20); await foto(p, "catalogo"); }],
  simple(`/lessons/SEN-02?${B}`, "lab", cuerpo),
  ["conexion", async () => { const p = await abrir(`/lessons/SEN-02?${B}`); await arriba(p, h(p, "Conexión")); await foto(p, "conexion"); }],
  ["pasos", async () => { const p = await abrir(`/lessons/SEN-02?${B}`); await arriba(p, h(p, "Pasos")); await foto(p, "pasos", { alto: 600 }); }],
  ["codigo", async () => { const p = await abrir(`/lessons/SEN-02/code?${B}`); await arriba(p, p.getByText("Volver al laboratorio").first(), 20); await foto(p, "codigo"); }],
  ["kit", async () => { const p = await abrir(`/lessons/SYS-02?board=arduino-uno-r3`); await arriba(p, h(p, "Encuentra la falla escondida")); await foto(p, "kit"); }],
  ["correr", async () => {
    const p = await abrir("/lessons/SYS-02?board=arduino-uno-r3");
    await correr(p); await p.waitForTimeout(9000);
    await arriba(p, h(p, /^Vista previa/)); await foto(p, "correr");
    await p.getByRole("button", { name: "sp 150" }).first().click(); await p.waitForTimeout(4500);
    await arriba(p, p.getByText("Freno en el eje").first(), 130); await foto(p, "motor", { alto: 640 });
  }],
  ["i2c", async () => { const p = await abrir("/lessons/SYS-13?board=arduino-uno-r3"); await correr(p); await p.waitForTimeout(6000); await arriba(p, p.locator("summary").filter({ hasText: "Transacciones I²C" }).first()); await foto(p, "i2c", { alto: 640 }); }],
  ["banco", async () => {
    const p = await abrir("/colegio/proyectos/COL-07", 5000);
    p.on("dialog", (d) => d.accept());
    await p.getByRole("button", { name: "Ármalo por mí" }).first().click(); await p.waitForTimeout(2500);
    await p.getByRole("button", { name: "Probar", exact: true }).first().click(); await p.waitForTimeout(8000);
    await arriba(p, h(p, "Pruébalo en el simulador"), 20); await foto(p, "tiempo", { alto: 400 });
    // drawn by software the bench falls back to 2D: ask for the 3D again and take it at once
    const en3d = p.getByRole("button", { name: "Vista 3D" }).first();
    await arriba(p, h(p, "Piezas"), 20);
    if (await en3d.count()) await en3d.click();
    await p.locator("canvas").first().waitFor();
    await p.waitForTimeout(1200); await foto(p, "banco");
  }],
  simple(`/lessons/projects?${B}`, "proyectos", cuerpo),
  ["esquematico", async () => {
    const p = await abrir(`/lessons/guided?${B}`);
    await p.getByRole("button", { name: "Empezar este laboratorio" }).nth(2).click(); await p.waitForTimeout(5000);
    await p.getByRole("tab", { name: "Esquemático" }).first().click(); await p.waitForTimeout(1000);
    await arriba(p, h(p, /^Vistas del proyecto/i), 20); await foto(p, "esquematico");
    const ini = p.getByRole("button", { name: "Arrancar", exact: true }).first();
    await ini.click(); await p.waitForTimeout(9000); await arriba(p, p.getByText(/^Tiempo simulado/).first(), 80); await foto(p, "red");
    await p.getByRole("tab", { name: "3D" }).first().click(); await p.waitForTimeout(1500);
    const igual = p.getByRole("button", { name: "Ver el montaje en 3D igual" }).first();
    if (await igual.count()) await igual.click();
    await p.waitForTimeout(7000); await arriba(p, h(p, /^Vistas del proyecto/i), 20); await foto(p, "tresd");
  }],
  simple(`/parts?${B}`, "piezas", cuerpo),
  simple(`/parts/chip?${B}`, "chip", cuerpo),
  simple(`/boards?${B}`, "placas", cuerpo),
  ["placa", async () => { const p = await abrir("/boards/nucleo-g474re?board=nucleo-g474re", 9000); await arriba(p, h(p, "Conoce la placa"), 20); await p.waitForTimeout(2500); await foto(p, "placa"); }],
  simple(`/datasheet?${B}`, "datos", cuerpo),
  ["teoria", async () => { const p = await abrir(`/theory/pcb-v12?${B}`, 5000); await p.getByRole("link", { name: /^Leer en español/ }).first().click(); await p.waitForTimeout(6000); await foto(p, "teoria", cuerpo); }],
  ["pcb", async () => foto(await abrir(`/pcb?${B}`, 12000), "pcb", cuerpo)],
  ["tutorial", async () => { const p = await abrir(`/pcb/tutorials/guided-kicad-mini-tutorial-a-hierarchical-sensor-node-schematic?step=4&${B}`); await arriba(p, h(p, /^Paso 3 de/)); await foto(p, "tutorial"); }],
  ["fallas", async () => { const p = await abrir(`/pcb/faults?${B}`); await arriba(p, h(p, /^Antes de pedir la placa/), 20); await foto(p, "fallas"); }],
  ["revisar", async () => { const p = await abrir(`/pcb/check?${B}`); await p.getByRole("button", { name: "Probar con el shield con error" }).click(); await p.getByText("DRC (placa)").first().waitFor({ timeout: 80000 }); await p.waitForTimeout(1500); await arriba(p, p.getByText("DRC (placa)").first(), 260); await foto(p, "revisar"); }],
  ["potencia", async () => { const p = await abrir(`/circuits/power/fast?${B}`); await arriba(p, h(p, "Pruébalo"), 20); await foto(p, "potencia", { alto: 560 }); }],
  ["tutor", async () => {
    const p = await abrir(`/lessons/SEN-02?${B}`);
    await p.getByRole("button", { name: /PhD Radrigan/ }).last().click();
    const d = p.getByRole("dialog").or(p.locator("aside")).filter({ has: p.locator("textarea") }).last();
    await d.locator("textarea").fill("¿Por qué el BME688 necesita leer su calibración antes de medir?");
    await d.locator("textarea").press("Enter");
    await p.waitForTimeout(3000);
    await d.getByRole("button", { name: "Detener" }).waitFor({ state: "hidden", timeout: 100000 }).catch(() => errors.push("tutor: no terminó de responder"));
    await p.waitForTimeout(1500); await foto(p, "tutor", { sinTutor: false });
  }],
  simple("/colegio", "colegio", cuerpo),
  simple("/colegio/docentes", "docentes", cuerpo),
  simple(`/settings?${B}`, "ajustes", cuerpo),
].filter(([n]) => !only.length || only.includes(n));

// four pages at a time
const cola = [...shots];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let s = cola.shift(); s; s = cola.shift()) {
    try { await s[1](); console.log("ok", s[0]); }
    catch (e) { errors.push(`${s[0]}: ${e.message.split("\n").slice(0, 3).join(" ")}`); }
  }
}));
await browser.close();
if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
