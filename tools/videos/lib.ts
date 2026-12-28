// Etapa 28.1, Parte B: what a video script (guion) uses to record the platform as a person would
// use it. Chromium's own screencast gives the frames, at 1920×1080 (sharper than recordVideo); a
// cursor drawn in the page shows where the pointer goes and each click. The page is in English and
// a voice narrates (Kokoro, tools/videos/voz): each line's own length sets the timing and its
// captions, in English and Spanish. Node runs this file as is (only erasable TypeScript).
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, CDPSession, Locator, Page } from "playwright-core";

export interface Guion {
  /** File names and the id on the front page: v1-overview, … */
  readonly id: string;
  readonly titulo: { readonly es: string; readonly en: string };
  /** The section already chosen when the video starts; null shows the front page. */
  readonly seccion: "colegio" | "universidad" | null;
  /** The hash route the video starts at, already loaded. */
  readonly inicio: string;
  /** The second of the video its still (poster) is taken from. */
  readonly portada?: number;
  grabar(s: Escena): Promise<void>;
}

export type Destino = Locator | { readonly x: number; readonly y: number };

interface Cuadro {
  readonly file: string;
  readonly ts: number;
}
interface Subtitulo {
  readonly start: number;
  end: number;
  readonly es: string;
  readonly en: string;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** The cursor, the click ripple, and what the recording must not show (the dev tools button). */
export const CURSOR_SCRIPT = `(() => {
  const install = () => {
    if (document.getElementById("__video-cursor")) return;
    const style = document.createElement("style");
    style.textContent = \`
      #__video-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; z-index: 2147483647;
        pointer-events: none; transform: translate(-100px, -100px); filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.35)); }
      .__video-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 44px; height: 44px;
        margin: -22px 0 0 -22px; border-radius: 50%; border: 3px solid rgb(47 128 237 / 0.85);
        background: rgb(47 128 237 / 0.18); animation: __video-ripple 520ms ease-out forwards; }
      @keyframes __video-ripple { from { transform: scale(0.35); opacity: 1; } to { transform: scale(1.25); opacity: 0; } }
      [aria-label="Open Tanstack query devtools"], .tsqd-parent-container, vite-error-overlay { display: none !important; }
    \`;
    document.documentElement.appendChild(style);
    const c = document.createElement("div");
    c.id = "__video-cursor";
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M4 2.5 11.6 22l2.7-8.1 8.2-2.9z" fill="#14181f" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    const at = (x, y) => c.style.setProperty("transform", "translate(" + (x - 4) + "px, " + (y - 2.5) + "px)");
    addEventListener("mousemove", (e) => at(e.clientX, e.clientY), true);
    addEventListener("pointermove", (e) => at(e.clientX, e.clientY), true);
    addEventListener("mousedown", (e) => {
      const r = document.createElement("div");
      r.className = "__video-ripple";
      r.style.left = e.clientX + "px";
      r.style.top = e.clientY + "px";
      document.documentElement.appendChild(r);
      setTimeout(() => r.remove(), 600);
    }, true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
})();`;

export class Escena {
  readonly page: Page;
  readonly base: string;
  readonly dir: string;
  #cuadros: Cuadro[] = [];
  #subs: Subtitulo[] = [];
  #x = 640;
  #y = 400;
  #t0 = 0;
  #fin = 0;
  #pausa = 0;
  #pausas = 0;
  #reanudo = 0;
  #voz: { readonly start: number; readonly file: string }[] = [];
  #vozFin = 0;
  #cdp: CDPSession | null = null;

  constructor(page: Page, base: string, dir: string) {
    this.page = page;
    this.base = base;
    this.dir = dir;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
  }

  /** A route of the platform, in English. */
  url(ruta: string): string {
    return `${this.base}/?lang=en#${ruta}`;
  }

  // ---- the recording ------------------------------------------------------------------------

  async empezar(): Promise<void> {
    const cdp = await this.page.context().newCDPSession(this.page);
    this.#cdp = cdp;
    cdp.on("Page.screencastFrame", (f) => {
      void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
      if (this.#pausa) return;
      const file = `f${String(this.#cuadros.length).padStart(5, "0")}.jpg`;
      writeFileSync(join(this.dir, file), Buffer.from(f.data, "base64"));
      // the time the frame was drawn, minus the time spent paused (setup the video doesn't show)
      // One drawn during a pause but delivered after it counts from the end of the pause: with its own
      // time it would go back, and the picture would fall behind the voice.
      const drawn = Math.max(f.metadata.timestamp ?? Date.now() / 1000, this.#reanudo);
      this.#cuadros.push({ file, ts: drawn - this.#pausas });
    });
    // the page is 1280×720 drawn at 1.5× by the browser itself (grabar.ts), so the frames come at
    // 1920×1080 or a pixel more (codificar.sh crops to 1920×1080)
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1100, everyNthFrame: 1 });
    await this.mover({ x: this.#x, y: this.#y }, 1);
    // the first frame comes when something changes: nudge the page so it comes now
    await this.page.evaluate(() => window.scrollBy(0, 0));
    await sleep(300);
    this.#t0 = this.#cuadros[0]?.ts ?? Date.now() / 1000;
  }

  /** Stop showing: what happens until `seguir` is not in the video (loading, a slow emulator). */
  pausar(): void {
    this.#pausa = Date.now() / 1000;
  }

  seguir(): void {
    if (!this.#pausa) return;
    this.#reanudo = Date.now() / 1000;
    this.#pausas += this.#reanudo - this.#pausa;
    this.#pausa = 0;
  }

  #ahora(): number {
    return Date.now() / 1000 - this.#pausas - this.#t0;
  }

  /** Ends the recording: the frames list and the voice's lines for ffmpeg, and the two caption files. */
  async terminar(salida: string, id: string): Promise<{ duracion: number; cuadros: number }> {
    await this.esperarVoz();
    await sleep(1200);
    this.#fin = Date.now() / 1000 - this.#pausas;
    await this.#cdp?.send("Page.stopScreencast").catch(() => {});
    const c = this.#cuadros.filter((f) => f.ts >= this.#t0 - 0.5);
    // The time never goes back: a frame stamped a little before the last one (around a pause) takes its
    // time. Otherwise those steps add up and the picture falls behind the voice.
    let last = this.#t0;
    let atras = 0;
    const at = c.map((f) => {
      atras = Math.max(atras, last - f.ts);
      last = Math.min(this.#fin, Math.max(last, f.ts));
      return last;
    });
    if (atras > 1) throw new Error(`un cuadro llegó ${atras.toFixed(1)} s atrasado: la imagen no calzaría con la voz`);
    const lines = ["ffconcat version 1.0"];
    c.forEach((f, i) => lines.push(`file '${f.file}'`, `duration ${((at[i + 1] ?? this.#fin) - at[i]!).toFixed(4)}`));
    if (c.length) lines.push(`file '${c[c.length - 1]!.file}'`);
    writeFileSync(join(this.dir, "frames.txt"), lines.join("\n") + "\n");
    // each line of the voice: when it starts (seconds into the video) and its file in .cache/videos/voz
    writeFileSync(join(this.dir, "voz.txt"), this.#voz.map((v) => `${v.start.toFixed(3)} ${v.file}\n`).join(""));
    const duracion = this.#fin - this.#t0;
    for (const lang of ["es", "en"] as const) writeFileSync(join(salida, `${id}.${lang}.vtt`), vtt(this.#subs, lang, duracion));
    return { duracion, cuadros: c.length };
  }

  /** With VIDEOS_DEBUG=1, a screenshot in the recording's folder (not part of the video). */
  async foto(nombre: string): Promise<void> {
    if (!process.env.VIDEOS_DEBUG) return;
    await this.page.screenshot({ path: join(this.dir, `debug-${nombre}.png`) });
  }

  // ---- the voice and its captions ------------------------------------------------------------

  /** Starts a narrated line (the voice says `en`; captions in English and Spanish) and returns once
   * it is playing, so what comes next happens while it is said. A line waits for the one before to
   * end. A line not yet in the voice's cache is made with the recording paused. */
  async voz(en: string, es: string): Promise<void> {
    // a breath between two lines, as a narrator takes
    const falta = this.#vozFin ? this.#vozFin + 0.5 - this.#ahora() : 0;
    if (falta > 0) await sleep(falta * 1000);
    this.pausar();
    const { file, seconds } = await sintetizar(en);
    this.seguir();
    const start = this.#ahora();
    this.#voz.push({ start, file });
    this.#subs.push({ start, end: start + seconds, es, en });
    this.#vozFin = start + seconds;
  }

  /** A narrated line, waiting until it has been said and a breath after. */
  async hablar(en: string, es: string, despues = 200): Promise<void> {
    await this.voz(en, es);
    await this.esperarVoz();
    await sleep(despues);
  }

  /** Waits until the line being said ends. */
  async esperarVoz(): Promise<void> {
    const falta = this.#vozFin - this.#ahora();
    if (falta > 0) await sleep(falta * 1000);
  }

  // ---- the pointer ----------------------------------------------------------------------------

  async esperar(ms: number): Promise<void> {
    await sleep(ms);
  }

  async #punto(d: Destino): Promise<{ x: number; y: number }> {
    if ("x" in d && "y" in d && typeof d.x === "number") {
      const v = this.page.viewportSize() ?? { width: 1280, height: 720 };
      if (d.x < 0 || d.y < 0 || d.x > v.width || d.y > v.height) throw new Error(`punto fuera de la pantalla: ${Math.round(d.x)}, ${Math.round(d.y)}`);
      return d;
    }
    const loc = d as Locator;
    await loc.waitFor({ state: "visible" });
    const vh = this.page.viewportSize()?.height ?? 720;
    let b = await loc.boundingBox();
    if (!b || b.y < 60 || b.y + b.height > vh - 40) {
      await this.mostrar(loc);
      b = await loc.boundingBox();
    }
    if (!b) throw new Error("sin caja");
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }

  /** Moves the pointer there along a smooth path, at a person's pace. */
  async mover(d: Destino, ms?: number): Promise<{ x: number; y: number }> {
    const p = await this.#punto(d);
    const from = { x: this.#x, y: this.#y };
    const dist = Math.hypot(p.x - from.x, p.y - from.y);
    const dur = ms ?? Math.min(1100, Math.max(350, 300 + dist * 0.7));
    const t0 = Date.now();
    // a slight arc, as a hand moves
    const bend = Math.min(60, dist * 0.12);
    const nx = dist ? -(p.y - from.y) / dist : 0;
    const ny = dist ? (p.x - from.x) / dist : 0;
    for (;;) {
      const k = Math.min(1, (Date.now() - t0) / dur);
      const e = ease(k);
      const arc = Math.sin(Math.PI * e) * bend;
      await this.page.mouse.move(from.x + (p.x - from.x) * e + nx * arc, from.y + (p.y - from.y) * e + ny * arc);
      if (k >= 1) break;
      await sleep(14);
    }
    this.#x = p.x;
    this.#y = p.y;
    return p;
  }

  async clic(d: Destino, pausa = 450): Promise<void> {
    await this.mover(d);
    await sleep(160);
    await this.page.mouse.down();
    await sleep(90);
    await this.page.mouse.up();
    await sleep(pausa);
  }

  /** Presses, moves at a person's pace and lets go; `durante` runs while held, before letting go. */
  async arrastrar(desde: Destino, hasta: Destino, durante?: () => Promise<void>): Promise<void> {
    const a = await this.mover(desde);
    await sleep(150);
    await this.page.mouse.down();
    await sleep(120);
    const b = await this.#punto(hasta);
    const steps = Math.max(18, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 14));
    for (let i = 1; i <= steps; i++) {
      const e = ease(i / steps);
      await this.page.mouse.move(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e);
      await sleep(28);
    }
    this.#x = b.x;
    this.#y = b.y;
    await sleep(200);
    if (durante) await durante();
    // let go where the pointer is now (durante may have moved it)
    await this.page.mouse.move(this.#x + 1, this.#y);
    await this.page.mouse.move(this.#x, this.#y);
    await sleep(160);
    await this.page.mouse.up();
    await sleep(350);
  }

  /** Types at a visible speed. */
  async escribir(texto: string, ms = 55): Promise<void> {
    await this.page.keyboard.type(texto, { delay: ms });
  }

  async tecla(k: string, pausa = 300): Promise<void> {
    await this.page.keyboard.press(k);
    await sleep(pausa);
  }

  /** Scrolls smoothly until it is in the middle of the screen. */
  async mostrar(loc: Locator, bloque: "center" | "start" = "center"): Promise<void> {
    await loc.evaluate((e, block) => e.scrollIntoView({ behavior: "smooth", block }), bloque);
    await sleep(1100);
  }

  /** Scrolls smoothly by some pixels. */
  async bajar(px: number, ms = 1200): Promise<void> {
    await this.page.evaluate((y) => window.scrollBy({ top: y, behavior: "smooth" }), px);
    await sleep(ms);
  }
}

const VOZ_URL = process.env.VIDEOS_VOZ_URL ?? "http://127.0.0.1:8390";

/** One line from the voice server (tools/videos/voz/voz.py): its WAV in .cache/videos/voz and length. */
export async function sintetizar(text: string): Promise<{ file: string; seconds: number }> {
  const r = await fetch(`${VOZ_URL}/tts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  const data = (await r.json()) as { file?: string; seconds?: number; error?: string };
  if (!r.ok || !data.file || !data.seconds) throw new Error(`la voz no pudo decir «${text}»: ${data.error ?? r.status}`);
  return { file: data.file, seconds: data.seconds };
}

function stamp(t: number): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor(ms / 60_000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

function vtt(subs: readonly Subtitulo[], lang: "es" | "en", dur: number): string {
  const out = ["WEBVTT", ""];
  subs.forEach((c, i) => {
    const end = c.end < 0 ? dur : c.end;
    if (end - c.start < 0.3) return;
    out.push(String(i + 1), `${stamp(c.start)} --> ${stamp(Math.min(end, dur))}`, c[lang], "");
  });
  return out.join("\n");
}

/** The bench (3D or its 2D view), read from the page: where (on screen) a hole, a pin of the Uno or a ghost is. The
 *  recording runs on the development server, so the page can load the app's own geometry. */
export async function banco(page: Page): Promise<Banco> {
  return new Banco(page);
}

export interface Fantasma {
  readonly part: string | null;
  readonly ohms: number | null;
  readonly x: number;
  readonly y: number;
}

export class Banco {
  readonly page: Page;
  constructor(page: Page) {
    this.page = page;
  }

  /** Screen points of holes ("e10", "T+1") and Uno pins ("POWER:5"), seen by the current camera. */
  async donde(nombres: readonly string[]): Promise<Record<string, { x: number; y: number }>> {
    return this.page.evaluate(async (names) => {
      const api = (window as unknown as { __videoBanco: () => { scene: any; model: any; canvas: DOMRect } }).__videoBanco();
      const out: Record<string, { x: number; y: number }> = {};
      for (const n of names) {
        const g = api.model.ctx.grid;
        const h = g.holes.get(n);
        const at = h ? [h[0], g.top, h[1]] : api.model.scene.boardSpots.get(n);
        if (!at) continue;
        const p = api.scene.screenOf(at);
        out[n] = { x: api.canvas.x + p.x, y: api.canvas.y + p.y };
      }
      return out;
    }, nombres);
  }

  /** The breadboard's middle channel at a column, on screen: a click there (not on a hole) brings
   *  the camera closer to it. */
  async canal(col: number): Promise<{ x: number; y: number }> {
    const pts = await this.donde([`e${col}`, `f${col}`]);
    const a = pts[`e${col}`];
    const b = pts[`f${col}`];
    if (!a || !b) throw new Error(`sin columna ${col}`);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  /** The holes joined to this one inside the breadboard (any of them makes the same connection). */
  async grupo(hole: string): Promise<string[]> {
    return this.page.evaluate((h) => {
      const api = (window as unknown as { __videoBanco: () => { model: any } }).__videoBanco();
      for (const holes of api.model.ctx.grid.groups.values()) if ((holes as string[]).includes(h)) return [...(holes as string[])];
      return [h];
    }, hole);
  }

  /** Of the holes joined to `hole`, the one drawn farthest from a point (out from under a part). */
  async lejos(hole: string, de: { x: number; y: number }): Promise<{ x: number; y: number }> {
    const holes = await this.grupo(hole);
    const pts = await this.donde(holes);
    const best = Object.values(pts).sort((a, b) => Math.hypot(b.x - de.x, b.y - de.y) - Math.hypot(a.x - de.x, a.y - de.y))[0];
    if (!best) throw new Error(`sin agujero ${hole}`);
    return best;
  }

  /** The ghosts of the guided step: the centre of each part on screen; the ghost wires' ends. */
  async fantasmas(): Promise<{ items: Fantasma[]; wires: { from: string; to: string }[] }> {
    return this.page.evaluate(async () => {
      const api = (window as unknown as { __videoBanco: () => { scene: any; model: any; props: any; canvas: DOMRect } }).__videoBanco();
      const geo = await import(/* @vite-ignore */ "/src/domain/bench/geometry.ts");
      const ghost = api.props.ghost ?? { items: [], wires: [] };
      const items = (ghost.items ?? [])
        .filter((g: any) => g.at && "hole" in g.at)
        .map((g: any) => {
          const fp = api.model.ctx.footprint(g);
          const legs = geo.legSpots(g, fp, api.model.ctx.grid) as { at: [number, number, number] }[];
          const c = legs.reduce((a, l) => [a[0] + l.at[0] / legs.length, a[1] + l.at[1] / legs.length, a[2] + l.at[2] / legs.length], [0, 0, 0]);
          const p = api.scene.screenOf([c[0], c[1] + 1, c[2]]);
          return { part: g.part ?? null, ohms: g.ohms ?? null, x: api.canvas.x + p.x, y: api.canvas.y + p.y };
        });
      const end = (e: any) => ("hole" in e ? e.hole : e.board);
      const wires = (ghost.wires ?? []).map((w: any) => ({ from: end(w.from ?? w.a), to: end(w.to ?? w.b) }));
      return { items, wires };
    });
  }
}

/** Installs window.__videoBanco: the bench editor's scene, model and props, found in React's tree. */
export const BANCO_SCRIPT = `window.__videoBanco = () => {
  const el = document.querySelector('[role="application"]');
  // the node's own fiber may be the stale copy (React keeps two): start from the root's current tree
  const host = [...document.querySelectorAll("body > *")].find((n) => Object.keys(n).some((k) => k.startsWith("__reactContainer$")));
  const ck = host && Object.keys(host).find((k) => k.startsWith("__reactContainer$"));
  let f = null;
  const stack = ck ? [host[ck].stateNode.current] : [];
  while (stack.length) {
    const x = stack.pop();
    if (x.stateNode === el) { f = x; break; }
    if (x.sibling) stack.push(x.sibling);
    if (x.child) stack.push(x.child);
  }
  let scene3d = null, flat = null, model = null, props = null;
  while (f && !model) {
    let h = f.memoizedState;
    while (h && typeof h === "object" && "next" in h) {
      const v = h.memoizedState;
      const c = v && typeof v === "object" && "current" in v ? v.current : null;
      if (c && typeof c.screenOf === "function" && typeof c.pick === "function") {
        if (c.camera) scene3d = scene3d || c;
        else flat = flat || c;
      }
      const m = Array.isArray(v) ? v[0] : v;
      if (!model && m && m.ctx && m.ctx.grid && m.scene && m.scene.boardSpots) { model = m; props = f.memoizedProps; }
      h = h.next;
    }
    f = f.return;
  }
  // the 3D scene draws on its canvas; the 2D view on its svg: screenOf is relative to that box
  const canvas = el.querySelector("canvas");
  const svg = el.querySelector("svg");
  const scene = canvas ? scene3d : flat;
  const box = (canvas || svg).getBoundingClientRect();
  return { scene, model, props, canvas: box };
};`;

export async function preparar(ctx: BrowserContext, seccion: Guion["seccion"]): Promise<void> {
  await ctx.addInitScript((s) => {
    localStorage.setItem("esp-theme", '"light"');
    if (s) localStorage.setItem("firmlab-section", JSON.stringify(s));
  }, seccion);
  await ctx.addInitScript(CURSOR_SCRIPT);
  await ctx.addInitScript(BANCO_SCRIPT);
}
