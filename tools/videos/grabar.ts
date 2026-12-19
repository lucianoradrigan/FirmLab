// Etapa 28.1, Parte B: records the demo videos. `make videos` runs it in the Playwright image and
// then codificar.sh turns each recording into the MP4s, the still and (V1) the README clip.
//   node tools/videos/grabar.ts [id …]      (every script in guiones/ when no id is given)
// VIDEOS_URL is the platform to record (default http://127.0.0.1:5180, the local install running
// with `make up`: the 3D bench needs the development server).
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { Escena, type Guion, preparar } from "./lib.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const base = process.env.VIDEOS_URL ?? "http://127.0.0.1:5180";
const salida = join(root, "docs", "media", "videos");
const crudo = join(root, ".cache", "videos");
mkdirSync(salida, { recursive: true });

const pedidos = process.argv.slice(2);
const files = readdirSync(join(here, "guiones"))
  .filter((f) => f.endsWith(".ts"))
  .sort()
  .filter((f) => !pedidos.length || pedidos.some((p) => f.startsWith(p)));

const browser = await chromium.launch({
  // the 3D bench without a GPU: SwiftShader, as in the tests
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars"],
});
const resumen: Record<string, { duracion: number; cuadros: number }> = {};
let fallos = 0;
for (const f of files) {
  const g = (await import(join(here, "guiones", f))).default as Guion;
  // a clean profile per video: nothing of anyone's browser on screen
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: "es-CL", colorScheme: "light", timezoneId: "America/Santiago" });
  await preparar(ctx, g.seccion);
  const page = await ctx.newPage();
  page.on("dialog", (d) => void d.accept());
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  const s = new Escena(page, base, join(crudo, g.id));
  const t = Date.now();
  try {
    await page.goto(s.url(g.inicio), { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    await g.grabar(s);
    resumen[g.id] = await s.terminar(salida, g.id);
    console.log(`ok    ${g.id}  ${resumen[g.id]!.duracion.toFixed(1)} s  ${resumen[g.id]!.cuadros} cuadros  (${Math.round((Date.now() - t) / 1000)} s)`);
  } catch (e) {
    fallos++;
    await page.screenshot({ path: join(crudo, `${g.id}-error.png`) }).catch(() => {});
    const where = e instanceof Error ? (e.stack ?? "").split("\n").find((l) => l.includes("guiones/"))?.trim() : "";
    console.log(`FALLA ${g.id}: ${e instanceof Error ? e.message.split("\n")[0] : String(e)} ${where ?? ""}`);
  }
  if (errores.length) console.log(`      errores de la página: ${errores.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await browser.close();
writeFileSync(join(crudo, "resumen.json"), JSON.stringify(resumen, null, 2));
// the still of each video, for codificar.sh
const portadas = Object.fromEntries(
  await Promise.all(
    files.map(async (f) => {
      const g = (await import(join(here, "guiones", f))).default as Guion;
      return [g.id, g.portada ?? 4] as const;
    }),
  ),
);
writeFileSync(join(crudo, "portadas.json"), JSON.stringify(portadas, null, 2));
process.exit(fallos ? 1 : 0);
