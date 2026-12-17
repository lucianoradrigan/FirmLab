import type { Netlist } from "./netlist";

// Etapa 20.5: the schematic as a KiCad file (.kicad_sch), for KiCad's own checks (ERC) and to go
// on to the PCB. Each component gets its own simple symbol (a box with its pins on the left, drawn
// here: no KiCad library is copied or needed), and every pin a net label with its net's name, so
// KiCad builds the same nets. Everything is on the 1.27 mm grid; the uuids come from the content,
// so the same project gives the same file.

const G = 2.54;
const mm = (n: number) => (Math.round(n * 100) / 100).toString();
const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const FONT = "(effects (font (size 1.27 1.27)))";
const HIDDEN = "(effects (font (size 1.27 1.27)) (hide yes))";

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

export function kicadSchematic(n: Netlist, project: string): string {
  const root = uuidOf(`sheet:${project}`);
  const lib: string[] = [];
  const placed: string[] = [];
  const labels: string[] = [];
  const COLS = 4;
  const colW = 30 * G;
  let rowY = 20 * G;
  let rowH = 0;
  n.components.forEach((c, i) => {
    const col = i % COLS;
    if (col === 0 && i > 0) {
      rowY += rowH + 6 * G;
      rowH = 0;
    }
    const h = (c.pins.length + 1) * G;
    rowH = Math.max(rowH, h);
    const X = 20 * G + col * colW;
    const Y = rowY;
    const w = 10 * G;
    const name = c.ref;
    lib.push(
      `    (symbol ${q(`firmlab:${name}`)} (pin_names (offset 0.508)) (exclude_from_sim no) (in_bom yes) (on_board yes)`,
      `      (property "Reference" ${q(c.ref.replace(/\d+$/, ""))} (at 0 ${mm(G)} 0) ${FONT})`,
      `      (property "Value" ${q(c.value)} (at 0 ${mm(-h - G)} 0) ${FONT})`,
      `      (property "Footprint" "" (at 0 0 0) ${HIDDEN})`,
      `      (property "Datasheet" "" (at 0 0 0) ${HIDDEN})`,
      `      (property "Description" ${q(c.note ?? c.symbol)} (at 0 0 0) ${HIDDEN})`,
      `      (symbol ${q(`${name}_0_1`)} (rectangle (start 0 0) (end ${mm(w)} ${mm(-h)}) (stroke (width 0.254) (type default)) (fill (type background))))`,
      `      (symbol ${q(`${name}_1_1`)}`,
      ...c.pins.map(
        (p, k) => `        (pin passive line (at ${mm(-G)} ${mm(-(k + 1) * G)} 0) (length ${mm(G)}) (name ${q(p.name)} ${FONT}) (number ${q(p.num)} ${FONT}))`,
      ),
      "      )",
      "    )",
    );
    placed.push(
      `  (symbol (lib_id ${q(`firmlab:${name}`)}) (at ${mm(X)} ${mm(Y)} 0) (unit 1) (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no) (uuid ${q(uuidOf(`sym:${c.ref}`))})`,
      `    (property "Reference" ${q(c.ref)} (at ${mm(X)} ${mm(Y - G)} 0) ${FONT})`,
      `    (property "Value" ${q(c.value)} (at ${mm(X)} ${mm(Y + h + G)} 0) ${FONT})`,
      `    (property "Footprint" "" (at ${mm(X)} ${mm(Y)} 0) ${HIDDEN})`,
      `    (property "Datasheet" "" (at ${mm(X)} ${mm(Y)} 0) ${HIDDEN})`,
      ...c.pins.map((p) => `    (pin ${q(p.num)} (uuid ${q(uuidOf(`pin:${c.ref}:${p.num}`))}))`),
      `    (instances (project ${q(project)} (path ${q(`/${root}`)} (reference ${q(c.ref)}) (unit 1))))`,
      "  )",
    );
    // The pin's end is at (X - G, Y + (k + 1) G): the label sits on it, to its left.
    c.pins.forEach((p, k) => {
      labels.push(
        `  (label ${q(p.net)} (at ${mm(X - G)} ${mm(Y + (k + 1) * G)} 180) (effects (font (size 1.27 1.27)) (justify right bottom)) (uuid ${q(uuidOf(`label:${c.ref}:${p.num}`))}))`,
      );
    });
  });
  return [
    `(kicad_sch (version 20231120) (generator "firmlab") (generator_version "1.0") (uuid ${q(root)}) (paper "A2")`,
    `  (title_block (title ${q(project)}) (comment 1 "FirmLab"))`,
    "  (lib_symbols",
    ...lib,
    "  )",
    ...placed,
    ...labels,
    '  (sheet_instances (path "/" (page "1")))',
    ")",
    "",
  ].join("\n");
}
