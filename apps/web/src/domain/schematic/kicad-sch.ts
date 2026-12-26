import type { Drawing, Placed } from "./layout";
import { U_MM } from "./layout";
import type { Gfx, SymbolDef } from "./symbols";

// Etapa 20.5, rehecho en la Etapa 26.3: the schematic as a KiCad file (.kicad_sch, KiCad 9 format,
// read by KiCad 9 and 10), drawn from the same Drawing as the page: the same symbols at the same
// places (FirmLab's own, embedded in the file: no KiCad library is copied or needed), the supply
// and ground as power symbols with a power flag each, the short wires with their junctions, the
// net labels, a no-connect on every pin left free, and the title block. Checked with
// `kicad-cli sch erc`. The uuids come from the content: the same project gives the same file.

const mm = (u: number) => (Math.round(u * U_MM * 10000) / 10000).toString();
const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const FONT = "(effects (font (size 1.27 1.27)))";
const HIDDEN = "(effects (font (size 1.27 1.27)) (hide yes))";
const STROKE = "(stroke (width 0.254) (type default))";

/** A uuid made from text: FNV-1a, four ways. */
export function uuidOf(text: string): string {
  const parts: string[] = [];
  for (let seed = 0; seed < 4; seed++) {
    let h = (0x811c9dc5 ^ seed) >>> 0;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    parts.push(h.toString(16).padStart(8, "0"));
  }
  const hex = parts.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** KiCad's pin angle: which way the pin runs from its connection point to the body (y up). */
const ANGLE = { R: 0, U: 90, L: 180, D: 270 } as const;

/** A drawing in the library's coordinates: y goes up. */
function gfx(g: Gfx): string | null {
  const y = (v: number) => mm(-v);
  switch (g.t) {
    case "rect":
      return `(rectangle (start ${mm(g.x)} ${y(g.y)}) (end ${mm(g.x + g.w)} ${y(g.y + g.h)}) ${STROKE} (fill (type ${g.fill ? "background" : "none"})))`;
    case "line":
    case "poly": {
      const pts: string[] = [];
      for (let i = 0; i + 1 < g.pts.length; i += 2) pts.push(`(xy ${mm(g.pts[i] ?? 0)} ${y(g.pts[i + 1] ?? 0)})`);
      if (g.t === "poly") pts.push(`(xy ${mm(g.pts[0] ?? 0)} ${y(g.pts[1] ?? 0)})`);
      return `(polyline (pts ${pts.join(" ")}) ${STROKE} (fill (type ${g.t === "poly" && g.fill ? "outline" : "none"})))`;
    }
    case "circle":
      return `(circle (center ${mm(g.cx)} ${y(g.cy)}) (radius ${mm(g.r)}) ${STROKE} (fill (type ${g.fill ? "outline" : "none"})))`;
    case "text":
      // A pin's name and number are the pin's own: KiCad draws them.
      return g.pin ? null : `(text ${q(g.text)} (at ${mm(g.x)} ${y(g.y)} 0) ${FONT})`;
  }
}

/** A library symbol: `firmlab:<id>`, its drawing in unit 0, its pins in unit 1. */
function libSymbol(def: SymbolDef, refPrefix: string): string[] {
  const name = def.id;
  const flags = [def.power ? "(power)" : "", `(pin_numbers (hide ${def.showNumbers ? "no" : "yes"}))`, `(pin_names (offset ${def.showNames ? "0.508" : "0"}) (hide ${def.showNames ? "no" : "yes"}))`]
    .filter(Boolean)
    .join(" ");
  return [
    `    (symbol ${q(`firmlab:${name}`)} ${flags} (exclude_from_sim no) (in_bom ${def.power ? "no" : "yes"}) (on_board ${def.power ? "no" : "yes"})`,
    `      (property "Reference" ${q(refPrefix)} (at ${mm(def.refAt[0])} ${mm(-def.refAt[1])} 0) ${def.power ? HIDDEN : FONT})`,
    `      (property "Value" ${q(def.power ? name : "")} (at ${mm(def.valueAt[0])} ${mm(-def.valueAt[1])} 0) ${FONT})`,
    `      (property "Footprint" "" (at 0 0 0) ${HIDDEN})`,
    `      (property "Datasheet" "" (at 0 0 0) ${HIDDEN})`,
    `      (property "Description" "FirmLab" (at 0 0 0) ${HIDDEN})`,
    `      (symbol ${q(`${name}_0_1`)}`,
    ...def.gfx.flatMap((g) => {
      const s = gfx(g);
      return s ? [`        ${s}`] : [];
    }),
    "      )",
    `      (symbol ${q(`${name}_1_1`)}`,
    ...def.pins.map(
      (p) => `        (pin ${p.type} line (at ${mm(p.x)} ${mm(-p.y)} ${ANGLE[p.dir]}) (length ${mm(p.len)})${p.hidden ? " (hide yes)" : ""} (name ${q(p.name)} ${FONT}) (number ${q(p.num)} ${FONT}))`,
    ),
    "      )",
    "    )",
  ];
}

/** `y` is the text's baseline, as in the page's drawing: over a line, it stays over it. */
const justify = (a: "start" | "middle" | "end") => ` (justify${a === "start" ? " left" : a === "end" ? " right" : ""} bottom)`;

export function kicadSchematic(d: Drawing, project: string): string {
  const root = uuidOf(`sheet:${project}`);
  // One library symbol per drawing (a resistor turned another way is another symbol).
  const lib = new Map<string, { def: SymbolDef; prefix: string }>();
  const libName = (s: Placed) => {
    // Supplies share theirs; the rest are per component, so a mirrored one stays itself.
    const id = s.def.power ? s.def.id : s.ref;
    if (!lib.has(id)) lib.set(id, { def: { ...s.def, id }, prefix: s.def.power ? (s.def.id === "PWR_FLAG" ? "#FLG" : "#PWR") : s.ref.replace(/\d+$/, "") });
    return id;
  };
  const placed: string[] = [];
  let pwr = 0;
  for (const s of [...d.symbols, ...d.flags]) {
    const id = libName(s);
    const ref = s.def.power ? (s.def.id === "PWR_FLAG" ? s.ref : `#PWR0${String(++pwr).padStart(2, "0")}`) : s.ref;
    const key = `${ref}@${s.x},${s.y}`;
    const refAt = s.refText ?? { x: s.x + s.def.refAt[0], y: s.y + s.def.refAt[1], anchor: "middle" as const };
    const valAt = s.valueText ?? { x: s.x + s.def.valueAt[0], y: s.y + s.def.valueAt[1], anchor: "middle" as const };
    // A part's reference and value live in its block's title on the page: here they sit over it.
    const showRef = !s.def.power && !!s.refText;
    const showVal = s.def.power ? !!s.valueText || s.def.id === "PWR_FLAG" : !!s.valueText;
    placed.push(
      `  (symbol (lib_id ${q(`firmlab:${id}`)}) (at ${mm(s.x)} ${mm(s.y)} 0) (unit 1) (exclude_from_sim no) (in_bom ${s.def.power ? "no" : "yes"}) (on_board ${s.def.power ? "no" : "yes"}) (dnp no) (uuid ${q(uuidOf(`sym:${key}`))})`,
      `    (property "Reference" ${q(ref)} (at ${mm(refAt.x)} ${mm(refAt.y)} 0) (effects (font (size 1.27 1.27))${justify(refAt.anchor)}${showRef ? "" : " (hide yes)"}))`,
      `    (property "Value" ${q(s.value)} (at ${mm(valAt.x)} ${mm(valAt.y)} 0) (effects (font (size 1.27 1.27))${justify(valAt.anchor)}${showVal ? "" : " (hide yes)"}))`,
      `    (property "Footprint" ${q(s.footprint ?? "")} (at ${mm(s.x)} ${mm(s.y)} 0) ${HIDDEN})`,
      `    (property "Datasheet" "" (at ${mm(s.x)} ${mm(s.y)} 0) ${HIDDEN})`,
      `    (property "Description" "" (at ${mm(s.x)} ${mm(s.y)} 0) ${HIDDEN})`,
      // The official symbol with the same pin numbers, to swap it in KiCad (Edit > Change Symbols).
      ...(s.librarySymbol ? [`    (property "KiCad symbol" ${q(s.librarySymbol)} (at ${mm(s.x)} ${mm(s.y)} 0) ${HIDDEN})`] : []),
      ...s.def.pins.map((p) => `    (pin ${q(p.num)} (uuid ${q(uuidOf(`pin:${key}:${p.num}`))}))`),
      `    (instances (project ${q(project)} (path ${q(`/${root}`)} (reference ${q(ref)}) (unit 1))))`,
      "  )",
    );
  }
  const wires = d.wires.map(
    (w, i) => `  (wire (pts (xy ${mm(w.x1)} ${mm(w.y1)}) (xy ${mm(w.x2)} ${mm(w.y2)})) (stroke (width 0) (type default)) (uuid ${q(uuidOf(`wire:${i}:${w.x1},${w.y1},${w.x2},${w.y2}`))}))`,
  );
  const junctions = d.junctions.map((j) => `  (junction (at ${mm(j.x)} ${mm(j.y)}) (diameter 0) (color 0 0 0 0) (uuid ${q(uuidOf(`junction:${j.x},${j.y}`))}))`);
  const ncs = d.noConnects.map((n) => `  (no_connect (at ${mm(n.x)} ${mm(n.y)}) (uuid ${q(uuidOf(`nc:${n.x},${n.y}`))}))`);
  const labels = [...d.labels, ...(d.flagLabels ?? [])].map(
    (l) =>
      `  (label ${q(l.net)} (at ${mm(l.x)} ${mm(l.y)} ${l.side === "right" ? 0 : 180}) (fields_autoplaced yes) (effects (font (size 1.27 1.27)) (justify ${l.side === "right" ? "left" : "right"} bottom)) (uuid ${q(uuidOf(`label:${l.net}:${l.x},${l.y}`))}))`,
  );
  const notes = d.notes.map(
    (n) =>
      `  (text ${q(n.text)} (exclude_from_sim no) (at ${mm(n.x)} ${mm(n.y)} 0) (effects (font (size ${n.bold ? "1.524 1.524) (bold yes" : "1.27 1.27"}))${justify(n.anchor)}) (uuid ${q(uuidOf(`text:${n.x},${n.y}:${n.text}`))}))`,
  );
  const paper = d.paper.name === "fit" ? `(paper "User" ${mm(d.paper.w)} ${mm(d.paper.h)})` : `(paper ${q(d.paper.name)}${d.paper.portrait ? " portrait" : ""})`;
  const t = d.title;
  return [
    `(kicad_sch (version 20250114) (generator "firmlab") (generator_version "9.0") (uuid ${q(root)}) ${paper}`,
    t ? `  (title_block (title ${q(t.title)}) (date ${q(t.date)}) (rev ${q(t.rev)}) (company ${q(t.company ?? "FirmLab")}))` : `  (title_block (title ${q(project)}))`,
    "  (lib_symbols",
    ...[...lib.values()].flatMap((l) => libSymbol(l.def, l.prefix)),
    "  )",
    ...junctions,
    ...ncs,
    ...wires,
    ...labels,
    ...notes,
    ...placed,
    '  (sheet_instances (path "/" (page "1")))',
    "  (embedded_fonts no)",
    ")",
    "",
  ].join("\n");
}
