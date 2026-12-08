import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Block, Cell, CourseIndex, Inline, Unit, UnitEntry } from "@embedded-ia/pack-schema/theory";
import { type Course, EXCLUDED_MEDIA } from "./courses.ts";
import { TIKZ_PREFIX } from "./latex.ts";
import { at, attr, isNode, list, node, nodes, num, plain, type PNode, text } from "./pandoc.ts";

// Step 3: pandoc's AST of the flat LaTeX → the guide's theory documents (pack-schema/theory.ts).
// Headings split the book: the top level (parts, chapters) into groups, the next into units, and
// deeper headings stay inside their unit. Numbers follow LaTeX's (article or report) so that "Eq. 4"
// in the text and the "(4)" beside the equation agree. Any node this does not know is an error, so
// nothing is dropped silently; what is left out on purpose (raw TeX) is counted.

/** Environments that only lay things out: their content is kept, the wrapper is not. */
const TRANSPARENT = new Set(["", "center", "minipage", "multicols", "flushleft", "flushright", "figure", "table"]);
/** Environments that carry no content for the reader. */
const DROPPED = new Set(["titlepage"]);
/** Environments with a leading {argument} that is layout, not text (\begin{multicols}{2}). */
const LAYOUT_ARG = new Set(["multicols", "minipage"]);

export interface Conversion {
  readonly index: CourseIndex;
  readonly units: readonly Unit[];
  /** Figure files the units use, relative to the course folder. */
  readonly media: readonly string[];
  readonly warnings: readonly string[];
}

interface Target {
  readonly unit: string;
  readonly anchor?: string;
  readonly n?: string;
}

interface UnitDraft {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly n?: string;
  readonly blocks: Block[];
  readonly notes: (readonly Block[])[];
  headings: number;
}

interface GroupDraft {
  readonly id: string;
  readonly title: string;
  readonly n?: string;
  readonly units: UnitDraft[];
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** A URL-safe id from a title: at most 64 characters, cut between words. */
export function slug(s: string): string {
  const full = s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (full.length <= 64) return full || "section";
  const cut = full.slice(0, 65);
  return cut.slice(0, cut.lastIndexOf("-"));
}

/** Splits TeX at top-level `\\` (not inside braces or a nested environment). */
export function mathLines(tex: string): string[] {
  const lines: string[] = [];
  // pandoc wraps align in \begin{aligned}: rows are split at that level, not inside a matrix.
  const outer = /^\s*\\begin\{/.test(tex) ? 1 : 0;
  let depth = 0;
  let env = 0;
  let start = 0;
  for (let i = 0; i < tex.length; i++) {
    const ch = tex[i];
    if (ch === "\\") {
      if (tex.startsWith("\\begin{", i)) env++;
      else if (tex.startsWith("\\end{", i)) env--;
      else if (tex[i + 1] === "\\" && depth === 0 && env === outer) {
        lines.push(tex.slice(start, i));
        start = i + 2;
      }
      i++;
    } else if (ch === "{") depth++;
    else if (ch === "}") depth--;
  }
  lines.push(tex.slice(start));
  return lines.filter((l) => l.trim() !== "" && !/^\s*\\end\{[a-z*]+\}\s*$/.test(l));
}

const LABEL = /\\label\{([^}]*)\}/g;

/** The alt text of each TikZ drawing, by hash (latex.ts). */
export type TikzAlts = ReadonlyMap<string, string>;

export function convertCourse(course: Course, ast: unknown, courseDir: string, tikzAlts: TikzAlts = new Map()): Conversion {
  const warnings: string[] = [];
  const media = new Set<string>();
  const labels = new Map<string, Target>();
  const stats = { sectioning: 0, figures: 0, tikz: 0, excluded: 0, equations: 0, tables: 0, code: 0 };
  const usedIds = new Set<string>();
  const uniqueId = (base: string) => {
    let id = slug(base);
    for (let k = 2; usedIds.has(id); k++) id = `${slug(base)}-${k}`;
    usedIds.add(id);
    return id;
  };

  // LaTeX's counters.
  const c = { part: 0, chapter: 0, section: 0, sub: 0, subsub: 0, fig: 0, table: 0, eq: 0 };
  let appendix = false;
  const report = course.numbering === "report";
  const chapterN = () => (appendix ? String.fromCharCode(64 + c.chapter) : String(c.chapter));
  /** Figures, tables and equations: per chapter in a report, through the book in an article. */
  const itemN = (k: number) => (report ? `${chapterN()}.${k}` : String(k));

  const blocks = nodes(typeof ast === "object" && ast !== null && "blocks" in ast ? ast.blocks : undefined, "doc.blocks");
  const levels = [...new Set(collectHeaders(blocks).map((h) => num(at(h.c, 0, "Header"), "Header")))].sort((a, b) => a - b);
  const groupLevel = levels[0] ?? 1;
  const unitLevel = levels[1] ?? groupLevel + 1;

  const groups: GroupDraft[] = [];
  let group: GroupDraft | null = null;
  let unit: UnitDraft | null = null;

  const openGroup = (title: string, n?: string) => {
    group = { id: uniqueId(title), title, n, units: [] };
    groups.push(group);
    unit = null;
    return group;
  };
  const currentGroup = (): GroupDraft => group ?? openGroup(course.front);
  const openUnit = (title: string, n?: string, id?: string) => {
    const g = currentGroup();
    unit = { id: id ?? uniqueId(title), group: g.id, title, n, blocks: [], notes: [], headings: 0 };
    g.units.push(unit);
    return unit;
  };
  /** The unit text goes to: the open one, or an introduction to the group. */
  const currentUnit = (): UnitDraft => {
    if (unit) return unit;
    const g = currentGroup();
    return openUnit(g.title, g.n, uniqueId(`${g.id}-intro`));
  };

  // ── Inlines ────────────────────────────────────────────────────────────────────────────────
  /** Display maths and images found inside a paragraph, moved out after it. */
  type Spill = (b: Block) => void;

  const inlines = (xs: readonly PNode[], spill: Spill): Inline[] => {
    const out: Inline[] = [];
    const push = (i: Inline) => {
      const last = out[out.length - 1];
      if (i.t === "text" && last?.t === "text") out[out.length - 1] = { t: "text", v: last.v + i.v };
      else out.push(i);
    };
    for (const x of xs) {
      switch (x.t) {
        case "Str":
          push({ t: "text", v: text(x.c, "Str") });
          break;
        case "Space":
        case "SoftBreak":
          push({ t: "text", v: " " });
          break;
        case "LineBreak":
          push({ t: "br" });
          break;
        case "Emph":
          push({ t: "i", c: inlines(nodes(x.c, "Emph"), spill) });
          break;
        case "Strong":
          push({ t: "b", c: inlines(nodes(x.c, "Strong"), spill) });
          break;
        case "Underline":
          push({ t: "u", c: inlines(nodes(x.c, "Underline"), spill) });
          break;
        case "Superscript":
          push({ t: "sup", c: inlines(nodes(x.c, "Superscript"), spill) });
          break;
        case "Subscript":
          push({ t: "sub", c: inlines(nodes(x.c, "Subscript"), spill) });
          break;
        case "Strikeout":
        case "SmallCaps":
          for (const i of inlines(nodes(x.c, x.t), spill)) push(i);
          break;
        case "Quoted": {
          const double = node(at(x.c, 0, "Quoted"), "Quoted").t === "DoubleQuote";
          push({ t: "text", v: double ? "“" : "‘" });
          for (const i of inlines(nodes(at(x.c, 1, "Quoted"), "Quoted"), spill)) push(i);
          push({ t: "text", v: double ? "”" : "’" });
          break;
        }
        case "Cite":
        case "Span": {
          const a = x.t === "Span" ? attr(at(x.c, 0, "Span"), "Span") : null;
          // A \label inside text: the place to link to is the unit.
          if (a?.id && unit) labels.set(a.id, { unit: unit.id });
          for (const i of inlines(nodes(at(x.c, 1, x.t), x.t), spill)) push(i);
          break;
        }
        case "Code":
          push({ t: "code", v: text(at(x.c, 1, "Code"), "Code") });
          break;
        case "Math": {
          const kind = node(at(x.c, 0, "Math"), "Math").t;
          const tex = text(at(x.c, 1, "Math"), "Math");
          if (kind === "DisplayMath") spill(displayMath(tex, null));
          else push({ t: "math", v: tex.replace(LABEL, "").trim() });
          break;
        }
        case "Link": {
          const a = attr(at(x.c, 0, "Link"), "Link");
          const content = inlines(nodes(at(x.c, 1, "Link"), "Link"), spill);
          const href = text(at(at(x.c, 2, "Link"), 0, "Link"), "Link");
          if (href.startsWith("#")) {
            // Resolved once every label is known; `ref` marks pandoc's guessed text for a \ref.
            push({ t: "xref", unit: "", anchor: href.slice(1), c: a.kv.has("reference-type") ? [{ t: "text", v: "\u0000ref" }] : content });
          } else if (/^(https?:\/\/|mailto:|media:)/.test(href)) {
            push({ t: "link", href, c: content });
          } else {
            warnings.push(`link to "${href}" kept as text`);
            for (const i of content) push(i);
          }
          break;
        }
        case "Image":
          spill(figure(x, null, null));
          break;
        case "Note": {
          const u = currentUnit();
          const note: Block[] = [];
          for (const b of nodes(x.c, "Note")) note.push(...block(b));
          u.notes.push(note);
          push({ t: "fn", n: u.notes.length });
          break;
        }
        case "RawInline":
          break;
        default:
          throw new Error(`unknown inline ${x.t}`);
      }
    }
    return out;
  };

  /** Text with neighbouring text nodes joined and the ends trimmed; null when nothing is left. */
  const trimmed = (xs: Inline[]): Inline[] | null => {
    const out: Inline[] = [];
    for (const i of xs) {
      const last = out[out.length - 1];
      if (i.t === "text" && last?.t === "text") out[out.length - 1] = { t: "text", v: last.v + i.v };
      else out.push(i);
    }
    const first = out[0];
    if (first?.t === "text") out[0] = { t: "text", v: first.v.trimStart() };
    const lastIdx = out.length - 1;
    const last = out[lastIdx];
    if (last?.t === "text") out[lastIdx] = { t: "text", v: last.v.trimEnd() };
    const kept = out.filter((i) => !(i.t === "text" && i.v === ""));
    return kept.length ? kept : null;
  };

  // ── Figures, maths, tables ─────────────────────────────────────────────────────────────────
  function figure(image: PNode, caption: Inline[] | null, id: string | null): Block {
    const target = text(at(at(image.c, 2, "Image"), 0, "Image"), "Image");
    const altInlines = nodes(at(image.c, 1, "Image"), "Image");
    const tikzHash = target.startsWith(TIKZ_PREFIX) ? target.slice(TIKZ_PREFIX.length).replace(/\.svg$/, "") : null;
    const alt =
      (caption ? plainOf(caption) : "") ||
      (tikzHash ? (tikzAlts.get(tikzHash) ?? "") : plain(altInlines).replace(/^image$/, "")) ||
      "Figure";
    let n: string | undefined;
    if (caption) {
      c.fig++;
      n = itemN(c.fig);
      if (id) labels.set(id, { unit: currentUnit().id, anchor: id, n });
    }
    const base = { t: "fig" as const, alt, ...(caption ? { caption } : {}), ...(id ? { id } : {}), ...(n ? { n } : {}) };
    if (target.startsWith(TIKZ_PREFIX)) {
      const file = `theory/figures/${target.slice(TIKZ_PREFIX.length)}`;
      if (!existsSync(join(courseDir, file))) {
        warnings.push(`TikZ drawing ${target} has no SVG: run make theory`);
        return { ...base, missing: "tikz" };
      }
      stats.tikz++;
      media.add(file);
      return { ...base, src: file };
    }
    if (EXCLUDED_MEDIA.some((r) => r.test(target))) {
      stats.excluded++;
      return { ...base, missing: "excluded" };
    }
    const found = ["", ".png", ".jpg", ".jpeg", ".svg"].map((ext) => `${target}${ext}`).find((f) => existsSync(join(courseDir, "source", f)));
    if (!found) throw new Error(`figure "${target}" not found in ${course.id}/source`);
    stats.figures++;
    media.add(`source/${found}`);
    return { ...base, src: `source/${found}` };
  }

  function displayMath(tex: string, numbered: boolean | null): Block {
    stats.equations++;
    const ids = [...tex.matchAll(LABEL)].map((m) => m[1] ?? "");
    const v = tex.replace(LABEL, "").trim();
    if (!numbered) return { t: "math", v };
    // Every line LaTeX numbers gets the next number; a label takes its own line's.
    const lines = mathLines(tex);
    const numbers: string[] = [];
    for (const line of lines.length ? lines : [tex]) {
      if (/\\(nonumber|notag)\b/.test(line)) continue;
      c.eq++;
      const n = itemN(c.eq);
      numbers.push(n);
      for (const m of line.matchAll(LABEL)) if (m[1]) labels.set(m[1], { unit: currentUnit().id, anchor: m[1], n });
    }
    const id = ids[0];
    const n = numbers.length > 1 ? `${numbers[0]}–${numbers[numbers.length - 1]}` : numbers[0];
    return { t: "math", v, ...(id ? { id } : {}), ...(n ? { n } : {}) };
  }

  function cell(x: unknown): Cell {
    const [, , rowspan, colspan, content] = list(x, "Cell");
    const cs = num(colspan, "Cell");
    const rs = num(rowspan, "Cell");
    return { c: blockList(nodes(content, "Cell")), ...(cs > 1 ? { cs } : {}), ...(rs > 1 ? { rs } : {}) };
  }
  const rowsOf = (rows: unknown): Cell[][] => list(rows, "Rows").map((r) => list(at(r, 1, "Row"), "Row").map(cell));

  function table(x: PNode, label: string | null): Block[] {
    const [a, caption, colspecs, thead, tbodies, tfoot] = list(x.c, "Table");
    const head = rowsOf(at(thead, 1, "TableHead"));
    const body: Cell[][] = [];
    for (const b of list(tbodies, "TableBody")) body.push(...rowsOf(at(b, 2, "TableBody")), ...rowsOf(at(b, 3, "TableBody")));
    body.push(...rowsOf(at(tfoot, 1, "TableFoot")));
    // A one-column, one-cell "table" is how the Word-converted chapters drew a highlighted note.
    if (list(colspecs, "ColSpecs").length === 1 && head.length + body.length <= 2) {
      return [{ t: "box", kind: "note", c: [...head, ...body].flatMap((r) => r.flatMap((cl) => [...cl.c])) }];
    }
    stats.tables++;
    const capBlocks = nodes(at(caption, 1, "Caption"), "Caption");
    const capInlines = capBlocks.flatMap((b) => (b.t === "Plain" || b.t === "Para" ? inlines(nodes(b.c, b.t), () => {}) : []));
    const cap = trimmed(capInlines);
    const id = label ?? (attr(a, "Table").id || null);
    let n: string | undefined;
    if (cap) {
      c.table++;
      n = itemN(c.table);
      if (id) labels.set(id, { unit: currentUnit().id, anchor: id, n });
    }
    return [{ t: "table", head, rows: body, ...(cap ? { caption: cap } : {}), ...(id ? { id } : {}), ...(n ? { n } : {}) }];
  }

  // ── Blocks ─────────────────────────────────────────────────────────────────────────────────
  function paragraph(xs: readonly PNode[]): Block[] {
    const out: Block[] = [];
    let pending: Inline[] = [];
    const flush = () => {
      const t = trimmed(pending);
      if (t) out.push({ t: "p", c: t });
      pending = [];
    };
    const spill: Spill = (b) => {
      flush();
      out.push(b);
    };
    // Inlines are converted one by one so a spilled block lands between the text around it.
    for (const x of xs) pending.push(...inlines([x], spill));
    flush();
    return out;
  }

  function heading(x: PNode): Block[] {
    const level = num(at(x.c, 0, "Header"), "Header");
    const a = attr(at(x.c, 1, "Header"), "Header");
    const title = inlines(nodes(at(x.c, 2, "Header"), "Header"), () => {});
    const numbered = !a.classes.includes("unnumbered");
    stats.sectioning++;
    const depth = Math.min(3, Math.max(1, level - unitLevel)) as 1 | 2 | 3;
    let n: string | undefined;
    if (numbered && depth === 1) {
      c.sub++;
      c.subsub = 0;
      n = `${unitNumber()}.${c.sub}`;
    } else if (numbered && depth === 2) {
      c.subsub++;
      if (!report) n = `${unitNumber()}.${c.sub}.${c.subsub}`;
    }
    const u = currentUnit();
    u.headings++;
    const id = a.id ? slug(a.id) : undefined;
    if (a.id) labels.set(a.id, { unit: u.id, anchor: id, ...(n ? { n } : {}) });
    return [{ t: "h", level: depth, c: title, ...(id ? { id } : {}), ...(n ? { n } : {}) }];
  }

  const unitNumber = () => (report ? `${chapterN()}.${c.section}` : String(c.section));

  function div(x: PNode): Block[] {
    const a = attr(at(x.c, 0, "Div"), "Div");
    const kind = a.classes[0] ?? "";
    let content = nodes(at(x.c, 1, "Div"), "Div");
    if (DROPPED.has(kind)) return [];
    if (kind === "appendixmark") {
      appendix = true;
      c.chapter = 0;
      return [];
    }
    if (kind === "eqnum") {
      const out: Block[] = [];
      for (const b of content) {
        for (const m of mathIn(b)) out.push(displayMath(m, true));
      }
      return out;
    }
    if (LAYOUT_ARG.has(kind) || course.boxArgs.includes(kind)) {
      const [title, rest] = leadingArg(content);
      content = rest;
      if (course.boxArgs.includes(kind)) {
        const titleInlines = title ? trimmed(inlines(title, () => {})) : null;
        return [{ t: "box", kind, ...(titleInlines ? { title: titleInlines } : {}), c: blockList(content) }];
      }
    }
    const table0 = content.length === 1 && content[0]?.t === "Table" ? content[0] : null;
    if (table0 && a.id) return table(table0, a.id);
    if (TRANSPARENT.has(kind)) return blockList(content);
    const fixed = course.boxTitles[kind];
    return [{ t: "box", kind, ...(fixed ? { title: [{ t: "text", v: fixed }] } : {}), c: blockList(content) }];
  }

  function block(x: PNode): Block[] {
    switch (x.t) {
      case "Para":
      case "Plain":
        return paragraph(nodes(x.c, x.t));
      case "LineBlock":
        return paragraph(nodes(x.c, "LineBlock").flatMap((line, i) => [...(i ? [{ t: "LineBreak" }] : []), ...nodes(line, "LineBlock")]));
      case "Header":
        return heading(x);
      case "CodeBlock": {
        stats.code++;
        const a = attr(at(x.c, 0, "CodeBlock"), "CodeBlock");
        const lang = a.classes[0]?.toLowerCase();
        return [{ t: "code", v: text(at(x.c, 1, "CodeBlock"), "CodeBlock").replace(/\s+$/, ""), ...(lang ? { lang } : {}) }];
      }
      case "BulletList":
        return [{ t: "list", ordered: false, items: list(x.c, "BulletList").map((item) => blockList(nodes(item, "item"))) }];
      case "OrderedList": {
        const start = num(at(at(x.c, 0, "OrderedList"), 0, "OrderedList"), "OrderedList");
        const items = list(at(x.c, 1, "OrderedList"), "OrderedList").map((item) => blockList(nodes(item, "item")));
        return [{ t: "list", ordered: true, items, ...(start !== 1 ? { start } : {}) }];
      }
      case "DefinitionList":
        return [
          {
            t: "defs",
            items: list(x.c, "DefinitionList").map((d) => ({
              term: inlines(nodes(at(d, 0, "term"), "term"), () => {}),
              c: list(at(d, 1, "defs"), "defs").flatMap((def) => blockList(nodes(def, "def"))),
            })),
          },
        ];
      case "BlockQuote":
        return [{ t: "quote", c: blockList(nodes(x.c, "BlockQuote")) }];
      case "HorizontalRule":
        return [{ t: "hr" }];
      case "Table":
        return table(x, null);
      case "Figure": {
        const a = attr(at(x.c, 0, "Figure"), "Figure");
        const capBlocks = nodes(at(at(x.c, 1, "Figure"), 1, "Figure"), "Figure");
        const cap = trimmed(capBlocks.flatMap((b) => inlines(nodes(b.c, b.t), () => {})));
        const images = imagesIn(nodes(at(x.c, 2, "Figure"), "Figure"));
        if (images.length === 0) return blockList(nodes(at(x.c, 2, "Figure"), "Figure"));
        return images.map((img, i) => figure(img, i === images.length - 1 ? cap : null, i === images.length - 1 ? a.id || null : null));
      }
      case "Div":
        return div(x);
      case "RawBlock":
        return [];
      default:
        throw new Error(`unknown block ${x.t}`);
    }
  }

  function blockList(xs: readonly PNode[]): Block[] {
    return xs.flatMap(block);
  }

  // ── The book, heading by heading ───────────────────────────────────────────────────────────
  for (const x of liftHeaders(blocks)) {
    if (x.t === "Header") {
      const level = num(at(x.c, 0, "Header"), "Header");
      if (level <= unitLevel) {
        const a = attr(at(x.c, 1, "Header"), "Header");
        const title = plain(nodes(at(x.c, 2, "Header"), "Header"));
        const numbered = !a.classes.includes("unnumbered");
        stats.sectioning++;
        if (level === groupLevel) {
          let n: string | undefined;
          if (numbered && report) {
            c.chapter++;
            c.section = 0;
            c.fig = 0;
            c.table = 0;
            c.eq = 0;
            n = chapterN();
          } else if (numbered) {
            c.part++;
            n = ROMAN[c.part - 1];
          }
          const g = openGroup(title, n);
          if (a.id) labels.set(a.id, { unit: "", anchor: g.id, ...(n ? { n } : {}) });
        } else {
          let n: string | undefined;
          if (numbered) {
            c.section++;
            c.sub = 0;
            c.subsub = 0;
            n = unitNumber();
          }
          const u = openUnit(title, n);
          if (a.id) labels.set(a.id, { unit: u.id, ...(n ? { n } : {}) });
        }
        continue;
      }
    }
    currentUnit().blocks.push(...block(x));
  }

  // ── Cross-references, now that every label is known ────────────────────────────────────────
  for (const g of groups) {
    for (const [label, target] of labels) {
      if (target.unit === "" && target.anchor === g.id) {
        const first = g.units[0];
        if (first) labels.set(label, { unit: first.id, ...(target.n ? { n: target.n } : {}) });
      }
    }
  }
  const resolve = (i: Inline): Inline[] => {
    if (i.t !== "xref") return [mapInline(i, resolve)];
    const label = i.anchor ?? "";
    const target = labels.get(label);
    const guessed = i.c.length === 1 && i.c[0]?.t === "text" && i.c[0].v === "\u0000ref";
    if (!target || !target.unit) {
      warnings.push(`\\ref{${label}}: no such label`);
      return [{ t: "text", v: guessed ? "??" : "" }, ...(guessed ? [] : i.c)];
    }
    const c2: Inline[] = guessed ? [{ t: "text", v: target.n ?? "↗" }] : i.c.flatMap(resolve);
    return [{ t: "xref", unit: target.unit, ...(target.anchor ? { anchor: target.anchor } : {}), c: c2 }];
  };

  const units: Unit[] = [];
  const indexGroups = groups
    .filter((g) => g.units.length > 0)
    .map((g) => ({
      id: g.id,
      title: g.title,
      ...(g.n ? { n: g.n } : {}),
      units: g.units
        .map((u): UnitEntry | null => {
          const unitBlocks = mapBlocks(u.blocks, resolve);
          const notes = u.notes.map((n) => mapBlocks(n, resolve));
          const words = countWords(unitBlocks);
          if (unitBlocks.length === 0 && notes.length === 0) return null;
          units.push({ course: course.id, id: u.id, group: g.id, title: u.title, ...(u.n ? { n: u.n } : {}), words, blocks: unitBlocks, notes });
          return { id: u.id, title: u.title, ...(u.n ? { n: u.n } : {}), words, headings: u.headings };
        })
        .filter((u): u is UnitEntry => u !== null),
    }))
    .filter((g) => g.units.length > 0);

  return {
    index: {
      id: course.id,
      title: course.title,
      subtitle: course.subtitle,
      edition: course.edition,
      language: course.language,
      groups: indexGroups,
      stats,
    },
    units,
    media: [...media].sort(),
    warnings,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────────────────────

/** Headers anywhere in the tree (some sit inside layout environments). */
function collectHeaders(xs: readonly PNode[]): PNode[] {
  return xs.flatMap((x) => {
    if (x.t === "Header") return [x];
    if (x.t === "Div") return collectHeaders(nodes(at(x.c, 1, "Div"), "Div"));
    return [];
  });
}

/** A layout wrapper that holds a unit or group heading is opened, so the heading splits the book. */
function liftHeaders(xs: readonly PNode[]): PNode[] {
  return xs.flatMap((x) => {
    if (x.t !== "Div") return [x];
    const kind = attr(at(x.c, 0, "Div"), "Div").classes[0] ?? "";
    const inner = nodes(at(x.c, 1, "Div"), "Div");
    if (TRANSPARENT.has(kind) && inner.some((b) => b.t === "Header")) return liftHeaders(inner);
    return [x];
  });
}

/** The leading `{argument}` of an environment: pandoc puts it first in the first paragraph as a bare Span. */
function leadingArg(content: PNode[]): [PNode[] | null, PNode[]] {
  const first = content[0];
  if (!first || (first.t !== "Para" && first.t !== "Plain")) return [null, content];
  const xs = nodes(first.c, first.t);
  const span = xs[0];
  if (span?.t !== "Span") return [null, content];
  const a = attr(at(span.c, 0, "Span"), "Span");
  if (a.id || a.classes.length) return [null, content];
  let rest = xs.slice(1);
  while (rest[0] && (rest[0].t === "SoftBreak" || rest[0].t === "Space")) rest = rest.slice(1);
  const after = rest.length ? [{ t: first.t, c: rest }, ...content.slice(1)] : content.slice(1);
  return [nodes(at(span.c, 1, "Span"), "Span"), after];
}

function mathIn(x: unknown): string[] {
  if (isNode(x)) {
    if (x.t === "Math" && node(at(x.c, 0, "Math"), "Math").t === "DisplayMath") return [text(at(x.c, 1, "Math"), "Math")];
    return mathIn(x.c);
  }
  return Array.isArray(x) ? x.flatMap(mathIn) : [];
}

function imagesIn(xs: readonly PNode[]): PNode[] {
  return xs.flatMap((x) => {
    if (x.t === "Image") return [x];
    if (x.t === "Plain" || x.t === "Para") return imagesIn(nodes(x.c, x.t));
    if (x.t === "Div") return imagesIn(nodes(at(x.c, 1, "Div"), "Div"));
    return [];
  });
}

function plainOf(xs: readonly Inline[]): string {
  return xs
    .map((i) => {
      switch (i.t) {
        case "text":
        case "code":
        case "math":
          return i.v;
        case "br":
          return " ";
        case "fn":
          return "";
        default:
          return plainOf(i.c);
      }
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function mapInline(i: Inline, f: (i: Inline) => Inline[]): Inline {
  switch (i.t) {
    case "b":
    case "i":
    case "u":
    case "sup":
    case "sub":
      return { t: i.t, c: i.c.flatMap(f) };
    case "link":
      return { ...i, c: i.c.flatMap(f) };
    case "xref":
      return { ...i, c: i.c.flatMap(f) };
    default:
      return i;
  }
}

export function mapBlocks(bs: readonly Block[], f: (i: Inline) => Inline[]): Block[] {
  const mb = (b: Block): Block => {
    switch (b.t) {
      case "h":
      case "p":
        return { ...b, c: b.c.flatMap(f) };
      case "list":
        return { ...b, items: b.items.map((it) => mapBlocks(it, f)) };
      case "fig":
        return b.caption ? { ...b, caption: b.caption.flatMap(f) } : b;
      case "table": {
        const cells = (rows: readonly (readonly Cell[])[]) => rows.map((r) => r.map((cl) => ({ ...cl, c: mapBlocks(cl.c, f) })));
        return { ...b, head: cells(b.head), rows: cells(b.rows), ...(b.caption ? { caption: b.caption.flatMap(f) } : {}) };
      }
      case "box":
        return { ...b, c: mapBlocks(b.c, f), ...(b.title ? { title: b.title.flatMap(f) } : {}) };
      case "quote":
        return { ...b, c: mapBlocks(b.c, f) };
      case "defs":
        return { ...b, items: b.items.map((d) => ({ term: d.term.flatMap(f), c: mapBlocks(d.c, f) })) };
      default:
        return b;
    }
  };
  return bs.map(mb);
}

export function countWords(bs: readonly Block[]): number {
  let words = 0;
  const count = (s: string) => {
    words += s.split(/\s+/).filter(Boolean).length;
  };
  const onInline = (i: Inline): Inline[] => {
    if (i.t === "text") count(i.v);
    return [mapInline(i, onInline)];
  };
  mapBlocks(bs, onInline);
  // Code is read too, more slowly: a line counts as five words.
  const code = (b: readonly Block[]): void => {
    for (const x of b) {
      if (x.t === "code") words += x.v.split("\n").length * 5;
      else if (x.t === "box" || x.t === "quote") code(x.c);
      else if (x.t === "list") x.items.forEach(code);
    }
  };
  code(bs);
  return words;
}
