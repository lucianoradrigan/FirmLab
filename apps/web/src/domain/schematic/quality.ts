import { type Sheet, symbolExtent, TITLE_H, TITLE_W } from "./layout";
import { GRID, textWidth } from "./symbols";

// Etapa 26.3: how good a schematic sheet is, as numbers the tests check: blocks that overlap,
// texts covered by other texts or crossed by a line, wires crossing each other, connection points
// off the 1.27 mm grid, and anything outside the sheet's frame or under its title block.

export interface Quality {
  readonly overlaps: readonly string[];
  readonly coveredTexts: readonly string[];
  readonly crossings: number;
  readonly offGrid: readonly string[];
  readonly outside: readonly string[];
}

type Box = { x: number; y: number; w: number; h: number };
const meets = (a: Box, b: Box, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/** A text's box, from its anchor and size (Helvetica, about 0.62 em a character). */
function textBox(x: number, y: number, text: string, size: number, anchor: string | undefined): Box {
  const w = textWidth(text, size);
  const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
  return { x: x0, y: y - size * 0.75, w, h: size * 0.95 };
}

/** Whether the segment crosses the box's inside. */
function segmentInBox(x1: number, y1: number, x2: number, y2: number, b: Box): boolean {
  // Orthogonal or short slanted strokes: sample along it.
  const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 2));
  for (let i = 0; i <= steps; i++) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    if (x > b.x + 0.5 && x < b.x + b.w - 0.5 && y > b.y + 0.5 && y < b.y + b.h - 0.5) return true;
  }
  return false;
}

/**
 * The nets the drawing makes, as KiCad would read it: pins, wire ends and labels on the same point
 * are joined, labels of the same name too, and supply symbols of the same value. Each net as its
 * sorted "ref.pin" list; nets of one pin are left out.
 */
export function drawingNets(sheet: Sheet): string[][] {
  const d = sheet.drawing;
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.has(r) && parent.get(r) !== r) r = parent.get(r) ?? r;
    parent.set(x, r);
    return r;
  };
  const join = (a: string, b: string) => {
    const x = find(a);
    const y = find(b);
    if (x !== y) parent.set(y, x);
  };
  const pt = (x: number, y: number) => `@${Math.round(x)},${Math.round(y)}`;
  const pins: string[] = [];
  for (const s of d.symbols) {
    for (const p of s.def.pins) {
      if (s.def.power) {
        join(pt(s.x + p.x, s.y + p.y), `power:${s.value}`);
        continue;
      }
      const id = `${s.ref}.${p.num}`;
      pins.push(id);
      join(id, pt(s.x + p.x, s.y + p.y));
    }
  }
  for (const w of d.wires) join(pt(w.x1, w.y1), pt(w.x2, w.y2));
  for (const l of d.labels) join(pt(l.x, l.y), `label:${l.net}`);
  const nets = new Map<string, string[]>();
  for (const p of pins) nets.set(find(p), [...(nets.get(find(p)) ?? []), p]);
  return [...nets.values()]
    .filter((n) => n.length > 1)
    .map((n) => n.sort())
    .sort((a, b) => (a[0] ?? "").localeCompare(b[0] ?? ""));
}

export function sheetQuality(sheet: Sheet): Quality {
  const d = sheet.drawing;
  // Blocks: none on another (their titles and labels included).
  const overlaps: string[] = [];
  d.blocks.forEach((a, i) =>
    d.blocks.slice(i + 1).forEach((b) => {
      if (meets(a, b)) overlaps.push(`${a.id} × ${b.id}`);
    }),
  );
  // Texts: none on another, none crossed by a line (pin, wire, symbol stroke, frame).
  const texts = sheet.items.filter((it) => it.kind === "text" && it.role !== "frame");
  const boxes = texts.map((t) => textBox(t.n[0] ?? 0, t.n[1] ?? 0, t.text ?? "", t.size ?? 10, t.anchor));
  const coveredTexts: string[] = [];
  boxes.forEach((a, i) => {
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      if (b && meets(a, b, -0.5)) coveredTexts.push(`"${texts[i]?.text}" × "${texts[j]?.text}"`);
    }
  });
  const strokes = sheet.items.filter((it) => it.kind === "line" || (it.kind === "rect" && it.role !== "frame"));
  boxes.forEach((b, i) => {
    const t = texts[i];
    for (const s of strokes) {
      const n = s.n;
      const segs: number[][] =
        s.kind === "line"
          ? [[n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 0]]
          : [
              [n[0] ?? 0, n[1] ?? 0, (n[0] ?? 0) + (n[2] ?? 0), n[1] ?? 0],
              [n[0] ?? 0, (n[1] ?? 0) + (n[3] ?? 0), (n[0] ?? 0) + (n[2] ?? 0), (n[1] ?? 0) + (n[3] ?? 0)],
              [n[0] ?? 0, n[1] ?? 0, n[0] ?? 0, (n[1] ?? 0) + (n[3] ?? 0)],
              [(n[0] ?? 0) + (n[2] ?? 0), n[1] ?? 0, (n[0] ?? 0) + (n[2] ?? 0), (n[1] ?? 0) + (n[3] ?? 0)],
            ];
      if (segs.some(([x1 = 0, y1 = 0, x2 = 0, y2 = 0]) => segmentInBox(x1, y1, x2, y2, b))) {
        coveredTexts.push(`"${t?.text}" crossed by a ${s.role}`);
        break;
      }
    }
  });
  // Wires and pins: two of them crossing (not meeting at an end) is a crossing.
  const segs = sheet.items.filter((it) => it.kind === "line" && (it.role === "wire" || it.role === "pin"));
  let crossings = 0;
  for (let i = 0; i < segs.length; i++) {
    const [a1 = 0, b1 = 0, a2 = 0, b2 = 0] = segs[i]?.n ?? [];
    for (let j = i + 1; j < segs.length; j++) {
      const [c1 = 0, d1 = 0, c2 = 0, d2 = 0] = segs[j]?.n ?? [];
      const h1 = b1 === b2;
      const h2 = d1 === d2;
      if (h1 === h2) continue;
      const [hx1, hx2, hy] = h1 ? [Math.min(a1, a2), Math.max(a1, a2), b1] : [Math.min(c1, c2), Math.max(c1, c2), d1];
      const [vy1, vy2, vx] = h1 ? [Math.min(d1, d2), Math.max(d1, d2), c1] : [Math.min(b1, b2), Math.max(b1, b2), a1];
      if (vx > hx1 && vx < hx2 && hy > vy1 && hy < vy2) crossings++;
    }
  }
  // The grid: every wire end, label, junction, no-connect and pin's connection point.
  const offGrid: string[] = [];
  const on = (v: number) => Math.abs(v / GRID - Math.round(v / GRID)) < 1e-6;
  const check = (what: string, x: number, y: number) => {
    if (!on(x) || !on(y)) offGrid.push(`${what} (${x}, ${y})`);
  };
  for (const w of d.wires) {
    check(`wire ${w.net}`, w.x1, w.y1);
    check(`wire ${w.net}`, w.x2, w.y2);
  }
  for (const l of d.labels) check(`label ${l.net}`, l.x, l.y);
  for (const j of d.junctions) check("junction", j.x, j.y);
  for (const nc of d.noConnects) check("no-connect", nc.x, nc.y);
  for (const s of d.symbols) for (const p of s.def.pins) check(`${s.ref}.${p.num}`, s.x + p.x, s.y + p.y);
  // Inside the frame, and off the title block.
  const outside: string[] = [];
  const W = sheet.width;
  const H = sheet.height;
  const title: Box | null = d.title ? { x: W - 40 - TITLE_W, y: H - 40 - TITLE_H, w: TITLE_W, h: TITLE_H } : null;
  for (const s of d.symbols) {
    for (const [x, y] of symbolExtent(s)) {
      if (x < 0 || y < 0 || x > W || y > H) outside.push(`${s.ref} off the sheet`);
      else if (title && x > title.x && y > title.y) outside.push(`${s.ref} on the title block`);
    }
  }
  for (const b of d.blocks) if (b.x < 0 || b.y < 0 || b.x + b.w > W || b.y + b.h > H || (title && meets(b, title))) outside.push(`block ${b.id}`);
  return { overlaps, coveredTexts: [...new Set(coveredTexts)], crossings, offGrid, outside: [...new Set(outside)] };
}
