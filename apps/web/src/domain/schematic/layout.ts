import type { Component, Netlist, NetBus } from "./netlist";

// Etapa 20.5: where everything of the schematic goes, as a display list of plain shapes (lines,
// boxes, polygons, circles and text) in schematic units: the SVG component and the PDF writer
// draw the same list, so both look the same. Boards in a row; each board's parts in a column to
// its right, one per row; every pin ends in a net label with the net's name (no crossings, as
// KiCad's labels), and an LED's resistor sits wired beside its LED.

export type ItemKind = "line" | "rect" | "poly" | "circle" | "text";
export interface Item {
  readonly kind: ItemKind;
  /** line: x1,y1,x2,y2; rect: x,y,w,h; poly: points; circle: cx,cy,r; text: x,y */
  readonly n: readonly number[];
  readonly text?: string;
  readonly anchor?: "start" | "middle" | "end";
  readonly size?: number;
  /** body (strokes of a symbol), pin, wire, label, title, value, note. */
  readonly role: "body" | "pin" | "wire" | "label" | "title" | "value" | "glyph";
  readonly fill?: boolean;
  readonly net?: string;
  readonly bus?: NetBus;
  /** The component (ref) and project part it belongs to, for the selection. */
  readonly ref?: string;
  readonly part?: string;
}
export interface LabelSpot {
  readonly net: string;
  readonly bus: NetBus;
  readonly x: number;
  readonly y: number;
  readonly side: "left" | "right" | "down";
}
export interface Sheet {
  readonly width: number;
  readonly height: number;
  readonly items: readonly Item[];
  /** Where each net label sits: the view adds the simulation's state next to it. */
  readonly labels: readonly LabelSpot[];
  /** Each component's box, for the selection and the zoom-to. */
  readonly boxes: ReadonlyMap<string, { x: number; y: number; w: number; h: number; part?: string; board?: string }>;
}

const P = 20; // pin pitch
const STUB = 20;
const LABEL = 110; // room for a label beside a pin end
const CHAR = 6.4; // average width of a 10-unit character
const BOARD_W = 150;
const IC_W = 120;
const GAP = 22;

export const labelWidth = (text: string): number => Math.round(text.length * CHAR + 14);

/** The ordered parts of each board: each one's own row; an LED's resistor goes with its LED. */
function rowsOf(n: Netlist, board: string): Component[][] {
  const mine = n.components.filter((c) => c.board === board && c.symbol !== "board");
  const rows: Component[][] = [];
  const done = new Set<string>();
  for (const c of mine.filter((x) => x.part !== undefined)) {
    const series = mine.filter((r) => [`led:`, `divider:`, `divider-out:`, `divider-suggested:`].some((k) => r.note === `${k}${c.part ?? ""}`));
    const [first, ...rest] = series;
    if (c.symbol === "led" && first) rows.push([first, c], ...rest.map((r) => [r]));
    else rows.push([c], ...series.map((r) => [r]));
    for (const x of [c, ...series]) done.add(x.ref);
  }
  // The pull-ups, last.
  for (const c of mine) if (!done.has(c.ref)) rows.push([c]);
  return rows;
}

const TWO: ReadonlySet<string> = new Set(["resistor", "led", "button", "ldr"]);

export function layoutSchematic(n: Netlist, busOf: (net: string) => NetBus, stack: "row" | "column" = "row"): Sheet {
  const items: Item[] = [];
  const labels: LabelSpot[] = [];
  const boxes = new Map<string, { x: number; y: number; w: number; h: number; part?: string; board?: string }>();
  const label = (net: string, x: number, y: number, side: LabelSpot["side"], ref?: string, part?: string) => {
    const bus = busOf(net);
    labels.push({ net, bus, x, y, side });
    const w = labelWidth(net);
    if (side === "down") {
      items.push({ kind: "poly", n: [x, y, x + 6, y + 6, x + w / 2, y + 6, x + w / 2, y + 22, x - w / 2, y + 22, x - w / 2, y + 6, x - 6, y + 6], role: "label", net, bus, ref, part });
      items.push({ kind: "text", n: [x, y + 18], text: net, anchor: "middle", size: 10, role: "label", net, bus, ref, part });
      return;
    }
    const d = side === "right" ? 1 : -1;
    const x2 = x + d * 8;
    const x3 = x + d * (8 + w);
    items.push({ kind: "poly", n: [x, y, x2, y - 8, x3, y - 8, x3, y + 8, x2, y + 8], role: "label", net, bus, ref, part });
    items.push({ kind: "text", n: [x2 + d * 5, y + 3.5], text: net, anchor: side === "right" ? "start" : "end", size: 10, role: "label", net, bus, ref, part });
  };
  const pinLine = (x1: number, y1: number, x2: number, y2: number, net: string, ref: string, part?: string) =>
    items.push({ kind: "line", n: [x1, y1, x2, y2], role: "pin", net, bus: busOf(net), ref, part });

  // Boards side by side (a wide screen) or one under the other (a phone).
  let x0 = 20;
  let y0 = 40;
  let width = 0;
  let height = 0;
  for (const board of n.components.filter((c) => c.symbol === "board")) {
    const top = y0;
    const bh = 44 + board.pins.length * P;
    boxes.set(board.ref, { x: x0, y: top, w: BOARD_W, h: bh, board: board.board });
    items.push({ kind: "rect", n: [x0, top, BOARD_W, bh], role: "body", ref: board.ref });
    items.push({ kind: "text", n: [x0 + BOARD_W / 2, top - 8], text: board.ref, anchor: "middle", size: 10, role: "value", ref: board.ref });
    items.push({ kind: "text", n: [x0 + 10, top + 20], text: board.value, anchor: "start", size: 12, role: "title", ref: board.ref });
    board.pins.forEach((pin, i) => {
      const y = top + 44 + i * P;
      items.push({ kind: "text", n: [x0 + BOARD_W - 6, y + 3.5], text: pin.name, anchor: "end", size: 10, role: "body", ref: board.ref });
      pinLine(x0 + BOARD_W, y, x0 + BOARD_W + STUB, y, pin.net, board.ref);
      label(pin.net, x0 + BOARD_W + STUB, y, "right", board.ref);
    });
    height = Math.max(height, top + bh + 40);

    // The parts, to the right, a row each.
    const px = x0 + BOARD_W + STUB + LABEL + 40 + LABEL + STUB;
    let y = top;
    let right = px;
    for (const row of rowsOf(n, board.board ?? "")) {
      let x = px;
      let rowH = 0;
      row.forEach((c, k) => {
        const linked = k > 0; // wired to the one before it, no label between them
        if (TWO.has(c.symbol)) {
          const [a, b] = c.pins;
          if (!a || !b) return;
          const bodyW = 44;
          const cy = y + 24;
          const xa = linked ? x - 4 : x;
          if (!linked) {
            pinLine(xa - STUB, cy, xa, cy, a.net, c.ref, c.part);
            label(a.net, xa - STUB, cy, "left", c.ref, c.part);
          } else {
            items.push({ kind: "line", n: [x - 44, cy, xa, cy], role: "wire", net: a.net, bus: busOf(a.net), ref: c.ref, part: c.part });
          }
          drawGlyph(items, c, xa, cy, bodyW);
          pinLine(xa + bodyW, cy, xa + bodyW + STUB, cy, b.net, c.ref, c.part);
          const nextLinked = row[k + 1] !== undefined;
          if (!nextLinked) label(b.net, xa + bodyW + STUB, cy, "right", c.ref, c.part);
          items.push({ kind: "text", n: [xa + bodyW / 2, cy - 24], text: `${c.ref} ${c.value}`, anchor: "middle", size: 9, role: "value", ref: c.ref, part: c.part });
          boxes.set(c.ref, { x: xa - 4, y: cy - 28, w: bodyW + 8, h: 44, part: c.part, board: c.board });
          x = xa + bodyW + STUB + (nextLinked ? 44 : 0);
          rowH = Math.max(rowH, 56);
          right = Math.max(right, x + LABEL);
          return;
        }
        // A box with its pins on the left (an I²C sensor, a relay module, a servo, a potentiometer).
        const h = 30 + c.pins.length * P;
        items.push({ kind: "rect", n: [x, y, IC_W, h], role: "body", ref: c.ref, part: c.part });
        items.push({ kind: "text", n: [x + IC_W / 2, y - 6], text: c.ref, anchor: "middle", size: 10, role: "value", ref: c.ref, part: c.part });
        wrap(c.value, 18).forEach((line, li) => items.push({ kind: "text", n: [x + IC_W - 8, y + 16 + li * 12], text: line, anchor: "end", size: 9, role: "title", ref: c.ref, part: c.part }));
        drawBoxGlyph(items, c, x + IC_W - 30, y + h - 26);
        c.pins.forEach((pin, i) => {
          const py = y + 30 + i * P;
          items.push({ kind: "text", n: [x + 6, py + 3.5], text: pin.name, anchor: "start", size: 10, role: "body", ref: c.ref, part: c.part });
          pinLine(x - STUB, py, x, py, pin.net, c.ref, c.part);
          label(pin.net, x - STUB, py, "left", c.ref, c.part);
        });
        boxes.set(c.ref, { x, y, w: IC_W, h, part: c.part, board: c.board });
        rowH = Math.max(rowH, h + 14);
        right = Math.max(right, x + IC_W + 20);
        x += IC_W + 40;
      });
      y += rowH + GAP;
    }
    height = Math.max(height, y + 20);
    width = Math.max(width, right + 20);
    if (stack === "row") x0 = right + 80;
    else y0 = Math.max(y, top + bh + 40) + 40;
  }
  return { width: Math.max(width, 400), height: Math.max(height, 200), items, labels, boxes };
}

function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && (line + " " + word).length > max) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out.slice(0, 3);
}

/** A two-terminal symbol between (x, cy) and (x + w, cy). */
function drawGlyph(items: Item[], c: Component, x: number, cy: number, w: number) {
  const base = { role: "glyph" as const, ref: c.ref, part: c.part };
  const m = x + w / 2;
  switch (c.symbol) {
    case "resistor":
    case "ldr":
      // IEC: a rectangle.
      items.push({ ...base, kind: "line", n: [x, cy, x + 8, cy] }, { ...base, kind: "rect", n: [x + 8, cy - 6, w - 16, 12] }, { ...base, kind: "line", n: [x + w - 8, cy, x + w, cy] });
      if (c.symbol === "ldr") {
        for (const dx of [-6, 4]) items.push({ ...base, kind: "line", n: [m + dx - 8, cy - 20, m + dx, cy - 9] }, { ...base, kind: "poly", n: [m + dx, cy - 9, m + dx - 5, cy - 11, m + dx - 2, cy - 14], fill: true });
      }
      return;
    case "led":
      items.push(
        { ...base, kind: "line", n: [x, cy, m - 8, cy] },
        { ...base, kind: "poly", n: [m - 8, cy - 8, m - 8, cy + 8, m + 6, cy] },
        { ...base, kind: "line", n: [m + 6, cy - 8, m + 6, cy + 8] },
        { ...base, kind: "line", n: [m + 6, cy, x + w, cy] },
      );
      for (const dx of [0, 7]) items.push({ ...base, kind: "line", n: [m + dx - 2, cy - 10, m + dx + 6, cy - 18] }, { ...base, kind: "poly", n: [m + dx + 6, cy - 18, m + dx + 1, cy - 17, m + dx + 4, cy - 13], fill: true });
      return;
    case "button":
      items.push(
        { ...base, kind: "line", n: [x, cy, m - 10, cy] },
        { ...base, kind: "circle", n: [m - 10, cy, 2.5] },
        { ...base, kind: "circle", n: [m + 10, cy, 2.5] },
        { ...base, kind: "line", n: [m - 12, cy - 9, m + 12, cy - 9] },
        { ...base, kind: "line", n: [m, cy - 9, m, cy - 15] },
        { ...base, kind: "line", n: [m + 10, cy, x + w, cy] },
      );
      return;
    default:
      items.push({ ...base, kind: "rect", n: [x, cy - 8, w, 16] });
  }
}

/** The small picture inside a box symbol: a coil for a relay, M for a servo, an arrow for a pot. */
function drawBoxGlyph(items: Item[], c: Component, x: number, y: number) {
  const base = { role: "glyph" as const, ref: c.ref, part: c.part };
  if (c.symbol === "relay") {
    items.push({ ...base, kind: "rect", n: [x, y, 20, 12] }, { ...base, kind: "line", n: [x + 4, y + 12, x + 16, y] });
  } else if (c.symbol === "servo") {
    items.push({ ...base, kind: "circle", n: [x + 10, y + 6, 9] }, { ...base, kind: "text", n: [x + 10, y + 10], text: "M", anchor: "middle", size: 10 });
  } else if (c.symbol === "pot") {
    items.push({ ...base, kind: "rect", n: [x - 2, y + 2, 24, 8] }, { ...base, kind: "line", n: [x + 2, y + 16, x + 20, y - 4] }, { ...base, kind: "poly", n: [x + 20, y - 4, x + 14, y - 3, x + 18, y + 1], fill: true });
  }
}
