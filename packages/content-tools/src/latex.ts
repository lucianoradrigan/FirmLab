import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Course } from "./courses.ts";

// Step 1 of the conversion, before pandoc: one flat LaTeX file per course, with every \input
// inlined, the TikZ drawings swapped for the SVGs they compile to, and the few constructs pandoc
// would silently drop turned into something it keeps.

/** Where a drawing's SVG is referenced from the flat file; convert.ts maps it to theory/figures/. */
export const TIKZ_PREFIX = "@tikz/";

export interface TikzDrawing {
  readonly hash: string;
  /** What the drawing says, from its node labels: the figure's alt text. */
  readonly alt: string;
  /** A standalone document that compiles to just this drawing. */
  readonly document: string;
}

export interface FlatCourse {
  readonly tex: string;
  readonly tikz: readonly TikzDrawing[];
}

/** A line without its comment (an unescaped %). */
export function stripComment(line: string): string {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\") i++;
    else if (line[i] === "%") return line.slice(0, i);
  }
  return line;
}

const INPUT = /\\(?:input|include)\s*\{([^}]+)\}/g;

/** The file with every \input / \include replaced by the file's text, recursively. */
export function inlineInputs(dir: string, file: string, seen: readonly string[] = []): string {
  const path = existsSync(join(dir, file)) ? file : `${file}.tex`;
  if (seen.includes(path)) throw new Error(`\\input cycle: ${[...seen, path].join(" → ")}`);
  const text = readFileSync(join(dir, path), "utf8");
  return text
    .split("\n")
    .map((line) => {
      const code = stripComment(line);
      if (!INPUT.test(code)) return line;
      INPUT.lastIndex = 0;
      return code.replace(INPUT, (_, name: string) => inlineInputs(dir, name.trim(), [...seen, path]));
    })
    .join("\n");
}

const TIKZ = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}/g;

/** The preamble lines a drawing may need: colours, TikZ libraries, Unicode characters. */
export function tikzPreamble(styles: readonly string[]): string {
  const wanted = /^\s*\\(definecolor|colorlet|usetikzlibrary|DeclareUnicodeCharacter)\b/;
  const lines = styles.flatMap((text) => text.split("\n").filter((l) => wanted.test(l)));
  return [
    String.raw`\documentclass[tikz,border=4pt]{standalone}`,
    String.raw`\usepackage[T1]{fontenc}`,
    String.raw`\usepackage[utf8]{inputenc}`,
    String.raw`\usepackage{lmodern}`,
    String.raw`\renewcommand{\familydefault}{\sfdefault}`,
    String.raw`\usepackage{amsmath,amssymb}`,
    String.raw`\usepackage{xcolor}`,
    String.raw`\usetikzlibrary{arrows.meta,positioning,calc,shapes.geometric}`,
    ...lines.map((l) => l.replace(/^\s*\\RequirePackage/, "\\usepackage")),
  ].join("\n");
}

/** Pictures drawn over the page (the cover) are layout, not figures: they are dropped. */
const isPageOverlay = (source: string) => /remember picture|overlay/.test(source.slice(0, 200));

/** Without the alignment of a table's columns: pandoc would take a cell's first digit ("2-layer") as part of it. */
export const plainColumns = (tex: string): string =>
  tex.replace(/>\{\\(?:centering|raggedright|raggedleft)\\arraybackslash\}/g, "");

export function flattenCourse(course: Course, sourceDir: string): FlatCourse {
  let tex = inlineInputs(sourceDir, course.main);
  const preamble = tikzPreamble(course.styleFiles.map((f) => readFileSync(join(sourceDir, f), "utf8")));

  const tikz = new Map<string, TikzDrawing>();
  tex = tex.replace(TIKZ, (source) => {
    if (isPageOverlay(source)) return "";
    const document = `${preamble}\n\\begin{document}\n${source}\n\\end{document}\n`;
    const hash = createHash("sha256").update(document).digest("hex").slice(0, 16);
    tikz.set(hash, { hash, alt: tikzAlt(source), document });
    return `\\includegraphics{${TIKZ_PREFIX}${hash}.svg}`;
  });

  tex = plainColumns(captionedDrawings(tex))
    // pandoc cannot read the course's .sty; its macros come in the prelude instead.
    .replace(/^\\usepackage\{handbook\}.*$/m, "")
    .replace(/\\begin\{document\}/, (m) => `${m}\n${course.prelude}`)
    // Numbered display maths: marked so the converter knows which equations LaTeX numbers.
    .replace(/\\begin\{(equation|align|gather|multline)\}[\s\S]*?\\end\{\1\}/g, (m) => `\\begin{eqnum}${m}\\end{eqnum}`)
    .replace(/\\appendix\b/g, "\\begin{appendixmark}\\end{appendixmark}")
    // The guided lab's sheets are a PDF of page images: linked, not inlined.
    .replace(
      /\\includepdf(?:\[[^\]]*\])?\{([^}]+)\}/g,
      (_, file: string) => `\\par\\href{media:source/${file.trim()}}{Open the lab sheets (PDF)}\\par`,
    );
  return { tex, tikz: [...tikz.values()] };
}

/** The text of the brace group that opens at `from`, with the index after its closing brace. */
function braceGroup(tex: string, from: number): { body: string; end: number } | null {
  if (tex[from] !== "{") return null;
  let depth = 0;
  for (let i = from; i < tex.length; i++) {
    if (tex[i] === "\\") i++;
    else if (tex[i] === "{") depth++;
    else if (tex[i] === "}" && --depth === 0) return { body: tex.slice(from + 1, i), end: i + 1 };
  }
  return null;
}

/**
 * pandoc drops \captionof, and with it the caption, the number and the label of a drawing: here a
 * drawing followed by its \captionof{figure} becomes the figure environment it stands for.
 */
export function captionedDrawings(tex: string): string {
  const drawing = /(\\includegraphics\{@tikz\/[^}]*\})(\s*(?:\\end\{center\}\s*)?)\\captionof\{figure\}/g;
  let out = "";
  let last = 0;
  for (const m of tex.matchAll(drawing)) {
    const caption = braceGroup(tex, m.index + m[0].length);
    if (!caption) continue;
    const label = /^\s*(\\label\{[^}]*\})/.exec(tex.slice(caption.end));
    const inside = m[2]?.includes("\\end{center}") ? "\n\\end{center}\n" : "";
    out += `${tex.slice(last, m.index)}\\begin{figure}${m[1]}\\caption{${caption.body}${label?.[1] ?? ""}}\\end{figure}${inside}`;
    last = caption.end + (label?.[0].length ?? 0);
  }
  return out + tex.slice(last);
}

const NODE_TEXT = /\bnode\s*(?:\[[^\]]*\])?\s*(?:\([^)]*\))?\s*(?:at\s*\([^)]*\))?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;

/** "Diagram: GPIO edge, ISR-safe queue, FreeRTOS task": the labels of a drawing's nodes, in order. */
export function tikzAlt(source: string): string {
  const labels: string[] = [];
  for (const [, raw = ""] of source.matchAll(NODE_TEXT)) {
    const label = raw
      .replace(/\\\\(\[[^\]]*\])?/g, " ")
      .replace(/\\,|~/g, " ")
      .replace(/\\([%&_#$])/g, "$1")
      .replace(/\\[a-zA-Z]+\*?/g, "")
      .replace(/[{}$]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (label && !labels.includes(label)) labels.push(label);
  }
  const text = labels.join(", ");
  return text ? `Diagram: ${text.length > 280 ? `${text.slice(0, 277)}…` : text}` : "Diagram";
}

/** \part, \chapter, \section, \subsection, \subsubsection (starred or not) outside comments. */
export function countSectioning(tex: string): number {
  let body = tex;
  const start = tex.indexOf("\\begin{document}");
  if (start >= 0) body = tex.slice(start);
  const cmd = /\\(part|chapter|section|subsection|subsubsection)\*?\s*(\[[^\]]*\])?\s*\{/g;
  return body
    .split("\n")
    .map(stripComment)
    .reduce((n, line) => n + (line.match(cmd)?.length ?? 0), 0);
}
