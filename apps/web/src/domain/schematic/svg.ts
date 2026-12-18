import { BUS_COLOR } from "./colors";
import type { Item, Sheet } from "./layout";

// Etapa 20.5 (Etapa 26.3: the whole sheet, with its frame and title block): the schematic as a
// standalone SVG file, the same display list as the page, with its colours written in, on white.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const INK = "#1f2933";

export function itemSvg(it: Item): string {
  const color = it.bus ? BUS_COLOR[it.bus] : INK;
  const n = it.n.map((v) => Math.round(v * 100) / 100);
  switch (it.kind) {
    case "line":
      return `<line x1="${n[0]}" y1="${n[1]}" x2="${n[2]}" y2="${n[3]}" stroke="${color}"/>`;
    case "rect":
      return `<rect x="${n[0]}" y="${n[1]}" width="${n[2]}" height="${n[3]}" stroke="${color}" fill="${it.role === "body" && it.fill ? "#fffdf5" : "none"}"${it.role === "frame" ? ' stroke-width="0.8"' : ""}/>`;
    case "poly": {
      const fill = it.role === "label" ? `${color}22` : it.fill ? color : "none";
      return `<polygon points="${n.join(" ")}" stroke="${color}" fill="${fill}"/>`;
    }
    case "circle":
      return `<circle cx="${n[0]}" cy="${n[1]}" r="${n[2]}" stroke="${color}" fill="${it.fill ? color : "none"}"/>`;
    case "text": {
      const weight = it.role === "title" || it.bold ? ' font-weight="600"' : "";
      return `<text x="${n[0]}" y="${n[1]}" font-size="${it.size ?? 10}" text-anchor="${it.anchor ?? "start"}" fill="${INK}" stroke="none"${weight}>${esc(it.text ?? "")}</text>`;
    }
  }
}

export function schematicSvg(sheet: Sheet, title: string): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheet.width} ${sheet.height}" width="${sheet.width}" height="${sheet.height}" font-family="Helvetica, Arial, sans-serif" stroke-width="1.2" stroke-linecap="round">`,
    `<title>${esc(title)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    ...sheet.items.map(itemSvg),
    "</svg>",
    "",
  ].join("\n");
}
