import type { Block, Cell, CourseIndex, CourseTitles, Inline, TranslatedUnit, Unit } from "@firmlab/pack-schema/theory";
import { type CourseTranslation, type UnitTranslation, UnitTranslationSchema } from "@firmlab/pack-schema/theory";

// The Spanish of a handbook, kept apart from its LaTeX: packs/courses/<course>/translations/es/.
// A translation is tied to its text by the text itself. If the LaTeX changes, the old translation no
// longer matches: that text is shown in English again, and the test names it.
//
// A text is written on one line with light marks: **bold**, *italic*, __underlined__, `code`,
// $TeX$, ^{up}, _{down}, {br}, and [text]{1} for the first link or cross-reference of that text.

const SPECIAL = /[\\*`$[\]{}]|__|\^\{|_\{/g;
const escape = (s: string) => s.replace(SPECIAL, (m) => [...m].map((ch) => `\\${ch}`).join(""));

type Linked = Extract<Inline, { t: "link" | "xref" }>;

/** An inline text as the translator sees it. */
export function toMarkup(nodes: readonly Inline[], links: Linked[] = []): string {
  return nodes
    .map((n): string => {
      switch (n.t) {
        case "text":
          return escape(n.v);
        case "b":
          return `**${toMarkup(n.c, links)}**`;
        case "i":
          return `*${toMarkup(n.c, links)}*`;
        case "u":
          return `__${toMarkup(n.c, links)}__`;
        case "sup":
          return `^{${toMarkup(n.c, links)}}`;
        case "sub":
          return `_{${toMarkup(n.c, links)}}`;
        case "code":
          return `\`${n.v}\``;
        case "math":
          return `$${n.v}$`;
        case "br":
          return "{br}";
        case "fn":
          return `{fn${n.n}}`;
        case "link":
        case "xref": {
          links.push(n);
          const at = links.length;
          return `[${toMarkup(n.c, links)}]{${at}}`;
        }
      }
    })
    .join("");
}

/** The inline text a translation stands for; its links and cross-references are the source's. */
export function fromMarkup(markup: string, source: readonly Inline[]): Inline[] {
  const links: Linked[] = [];
  toMarkup(source, links);
  let at = 0;
  const fail = (why: string): never => {
    throw new Error(`${why} in "${markup}"`);
  };
  const until = (end: string): string => {
    const stop = markup.indexOf(end, at);
    if (stop < 0) return fail(`"${end}" is missing`);
    const inside = markup.slice(at, stop);
    at = stop + end.length;
    return inside;
  };
  const parse = (close: string | null): Inline[] => {
    const out: Inline[] = [];
    let text = "";
    const push = (n?: Inline) => {
      if (text) out.push({ t: "text", v: text });
      text = "";
      if (n) out.push(n);
    };
    while (at < markup.length) {
      if (close && markup.startsWith(close, at)) {
        at += close.length;
        push();
        return out;
      }
      const next = (s: string) => markup.startsWith(s, at) && ((at += s.length), true);
      if (next("\\")) text += markup[at++] ?? "";
      else if (next("**")) push(), out.push({ t: "b", c: parse("**") });
      else if (next("*")) push(), out.push({ t: "i", c: parse("*") });
      else if (next("__")) push(), out.push({ t: "u", c: parse("__") });
      else if (next("^{")) push(), out.push({ t: "sup", c: parse("}") });
      else if (next("_{")) push(), out.push({ t: "sub", c: parse("}") });
      else if (next("`")) push({ t: "code", v: until("`") });
      else if (next("$")) push({ t: "math", v: until("$") });
      else if (next("{br}")) push({ t: "br" });
      else if (next("{fn")) push({ t: "fn", n: Number(until("}")) });
      else if (next("[")) {
        push();
        const c = parse("]");
        const n = /^\{(\d+)\}/.exec(markup.slice(at));
        const link = n ? links[Number(n[1]) - 1] : undefined;
        if (!n || !link) return fail("a link without its number");
        at += n[0].length;
        out.push({ ...link, c });
      } else text += markup[at++] ?? "";
    }
    if (close) fail(`"${close}" is missing`);
    push();
    return out;
  };
  return parse(null);
}

/** What a translation may not change: its formulas, its code, its links and its notes. An arrow may be typed as →. */
export function fixedParts(markup: string): string[] {
  const parts = markup.replace(/\$[^$]*\$|`[^`]*`|\\[\s\S]/g, (m) => (m.startsWith("\\") ? "" : m));
  return (parts.match(/`[^`]*`|\$[^$]*\$|\]\{\d+\}|\{fn\d+\}/g) ?? []).filter((p) => p !== "$\\rightarrow$").sort();
}

/** Has words to translate once its formulas, code and links are taken out. */
const hasWords = (markup: string) => /\p{L}{2}/u.test(markup.replace(/`[^`]*`|\$[^$]*\$|\{\w+\}/g, ""));

type Swap = (nodes: readonly Inline[]) => readonly Inline[];
type SwapText = (text: string) => string;

function mapCell(cell: Cell, f: Swap, g: SwapText): Cell {
  return { ...cell, c: mapBlocks(cell.c, f, g) };
}

function mapBlocks(blocks: readonly Block[], f: Swap, g: SwapText): Block[] {
  return blocks.map((b): Block => {
    switch (b.t) {
      case "h":
      case "p":
        return { ...b, c: f(b.c) };
      case "list":
        return { ...b, items: b.items.map((it) => mapBlocks(it, f, g)) };
      case "quote":
        return { ...b, c: mapBlocks(b.c, f, g) };
      case "box":
        return { ...b, ...(b.title ? { title: f(b.title) } : {}), c: mapBlocks(b.c, f, g) };
      case "defs":
        return { ...b, items: b.items.map((d) => ({ term: f(d.term), c: mapBlocks(d.c, f, g) })) };
      case "fig": {
        if (!b.caption) return { ...b, alt: g(b.alt) };
        const caption = f(b.caption);
        return { ...b, caption, alt: plainOf(caption) };
      }
      case "table":
        return {
          ...b,
          ...(b.caption ? { caption: f(b.caption) } : {}),
          head: b.head.map((row) => row.map((c) => mapCell(c, f, g))),
          rows: b.rows.map((row) => row.map((c) => mapCell(c, f, g))),
        };
      case "code":
      case "math":
      case "hr":
        return b;
    }
  });
}

/** A text without marks, for the picture's description. */
const plainOf = (nodes: readonly Inline[]): string =>
  nodes.map((n) => ("c" in n ? plainOf(n.c) : "v" in n ? n.v : " ")).join("");

/** Every text of a unit that has words, once each, in reading order. */
export function textsOf(unit: Unit): string[] {
  const seen = new Set<string>();
  const see = (markup: string) => {
    if (hasWords(markup)) seen.add(markup);
  };
  const f: Swap = (nodes) => (see(toMarkup(nodes)), nodes);
  const g: SwapText = (text) => (see(escape(text)), text);
  mapBlocks(unit.blocks, f, g);
  unit.notes.forEach((n) => mapBlocks(n, f, g));
  return [...seen];
}

/** The unit in Spanish. A text without a translation of its present words stays in English and counts as pending. */
export function translateUnit(unit: Unit, translation: UnitTranslation): TranslatedUnit {
  const pending = new Set<string>();
  const find = (markup: string): string | null => {
    if (!hasWords(markup)) return null;
    const es = translation.texts[markup];
    if (es === undefined) pending.add(markup);
    return es ?? null;
  };
  const f: Swap = (nodes) => {
    const es = find(toMarkup(nodes));
    return es === null ? nodes : fromMarkup(es, nodes);
  };
  const g: SwapText = (text) => {
    const es = find(escape(text));
    return es === null ? text : plainOf(fromMarkup(es, []));
  };
  const blocks = mapBlocks(unit.blocks, f, g);
  const notes = unit.notes.map((n) => mapBlocks(n, f, g));
  const sameTitle = translation.title.en === unit.title;
  return {
    language: "es",
    reviewed: translation.reviewed,
    pending: pending.size + (sameTitle ? 0 : 1),
    unit: { ...unit, title: sameTitle ? translation.title.es : unit.title, blocks, notes },
  };
}

/** What is wrong with a unit's translation, in words the person who fixes it can use. */
export function translationProblems(unit: Unit, translation: UnitTranslation): string[] {
  const texts = textsOf(unit);
  const now = new Set(texts);
  const out: string[] = [];
  if (translation.unit !== unit.id) out.push(`is for "${translation.unit}"`);
  if (translation.title.en !== unit.title) out.push(`the title is now "${unit.title}"`);
  for (const text of texts) {
    const es = translation.texts[text];
    if (es === undefined) out.push(`new or changed, translate it: ${text}`);
    else if (fixedParts(es).join("\n") !== fixedParts(text).join("\n")) out.push(`its formulas, code or links differ: ${text}`);
  }
  for (const text of Object.keys(translation.texts)) if (!now.has(text)) out.push(`no longer in the handbook: ${text}`);
  return out;
}

/** The titles of the contents in Spanish; what is not translated is left out. */
export function translatedTitles(index: CourseIndex, course: CourseTranslation, units: readonly UnitTranslation[]): CourseTitles {
  const byId = new Map(units.map((u) => [u.unit, u]));
  const groups: Record<string, string> = {};
  const out: Record<string, string> = {};
  for (const g of index.groups) {
    const title = course.groups[g.title];
    if (title) groups[g.id] = title;
    for (const u of g.units) {
      const t = byId.get(u.id);
      if (t && t.title.en === u.title) out[u.id] = t.title.es;
    }
  }
  return { language: "es", title: course.title, subtitle: course.subtitle, groups, units: out };
}

export const parseUnitTranslation = (json: unknown): UnitTranslation => UnitTranslationSchema.parse(json);
