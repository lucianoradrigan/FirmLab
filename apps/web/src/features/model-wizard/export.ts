import { strToU8, zipSync } from "three/addons/libs/fflate.module.js";
import type { ChartSeries } from "./analyse";

// Etapa 17.6: a wizard's model as the contract's delivery (entregas/sensores/<sensor>/…), zipped,
// with validacion.png (measured against model) drawn on a canvas when the browser has one.

/** The files as a zip, under their delivery paths. */
export function zipModel(files: Readonly<Record<string, string>>, extra: Readonly<Record<string, Uint8Array>> = {}): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(files)) entries[path] = strToU8(text);
  for (const [path, bytes] of Object.entries(extra)) entries[path] = bytes;
  return zipSync(entries, { level: 6 });
}

/** The colours of the two lines, read from the page's design tokens. */
function tokens(): { measured: string; model: string; text: string; grid: string; surface: string } {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    measured: v("--topic-signal", "currentColor"),
    model: v("--topic-projects", "currentColor"),
    text: v("--ink", "currentColor"),
    grid: v("--line", "currentColor"),
    surface: v("--surface", "transparent"),
  };
}

/** validacion.png: one panel per magnitude, measured and model over the held-out samples; null without a canvas. */
export async function validationPng(chart: readonly ChartSeries[], labels: { measured: string; model: string }): Promise<Uint8Array | null> {
  const width = 900;
  const panel = 220;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = panel * Math.max(1, chart.length);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const c = tokens();
  ctx.fillStyle = c.surface;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "14px sans-serif";
  chart.forEach((s, k) => {
    const top = k * panel + 28;
    const h = panel - 48;
    const all = [...s.measured, ...s.model];
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const span = hi - lo || 1;
    const t0 = s.t[0] ?? 0;
    const t1 = s.t[s.t.length - 1] ?? 1;
    const x = (t: number) => 60 + ((t - t0) / (t1 - t0 || 1)) * (width - 80);
    const y = (v: number) => top + h - ((v - lo) / span) * h;
    ctx.strokeStyle = c.grid;
    ctx.strokeRect(60, top, width - 80, h);
    ctx.fillStyle = c.text;
    ctx.fillText(`${s.name} (${s.unit})   ${labels.measured} / ${labels.model}`, 60, top - 8);
    ctx.fillText(hi.toPrecision(5), 4, top + 12);
    ctx.fillText(lo.toPrecision(5), 4, top + h);
    for (const [values, colour] of [[s.measured, c.measured], [s.model, c.model]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      values.forEach((v, i) => (i ? ctx.lineTo(x(s.t[i] ?? 0), y(v)) : ctx.moveTo(x(s.t[i] ?? 0), y(v))));
      ctx.stroke();
    }
  });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

/** Hands a file to the browser's download. */
export function download(bytes: Uint8Array, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
