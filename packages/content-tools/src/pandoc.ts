// Reading pandoc's JSON AST (pandoc-types 1.23) without trusting its shape: every accessor checks.

export interface PNode {
  readonly t: string;
  readonly c?: unknown;
}

export function isNode(x: unknown): x is PNode {
  return typeof x === "object" && x !== null && typeof (x as { t?: unknown }).t === "string";
}

export function node(x: unknown, where: string): PNode {
  if (!isNode(x)) throw new Error(`pandoc AST: expected a node in ${where}, got ${JSON.stringify(x)?.slice(0, 80)}`);
  return x;
}

export function list(x: unknown, where: string): readonly unknown[] {
  if (!Array.isArray(x)) throw new Error(`pandoc AST: expected a list in ${where}`);
  return x;
}

export function text(x: unknown, where: string): string {
  if (typeof x !== "string") throw new Error(`pandoc AST: expected a string in ${where}`);
  return x;
}

export function num(x: unknown, where: string): number {
  if (typeof x !== "number") throw new Error(`pandoc AST: expected a number in ${where}`);
  return x;
}

export function at(x: unknown, i: number, where: string): unknown {
  return list(x, where)[i];
}

export const nodes = (x: unknown, where: string): PNode[] => list(x, where).map((n) => node(n, where));

/** An Attr: [id, classes, key-values]. */
export interface Attr {
  readonly id: string;
  readonly classes: readonly string[];
  readonly kv: ReadonlyMap<string, string>;
}

export function attr(x: unknown, where: string): Attr {
  const [id, classes, kv] = list(x, where);
  return {
    id: text(id, where),
    classes: list(classes, where).map((c) => text(c, where)),
    kv: new Map(list(kv, where).map((p) => [text(at(p, 0, where), where), text(at(p, 1, where), where)])),
  };
}

/** The plain text of inlines, for titles, alt text and ids. */
export function plain(inlines: readonly PNode[]): string {
  return inlines
    .map((n) => {
      switch (n.t) {
        case "Str":
          return text(n.c, "Str");
        case "Space":
        case "SoftBreak":
        case "LineBreak":
          return " ";
        case "Code":
          return text(at(n.c, 1, "Code"), "Code");
        case "Math":
          return text(at(n.c, 1, "Math"), "Math");
        case "Note":
          return "";
        case "Quoted":
        case "Cite":
        case "Link":
        case "Image":
        case "Span":
          // [attr | quote type | citations, inlines, ...]
          return plain(nodes(at(n.c, 1, n.t), n.t));
        default:
          return Array.isArray(n.c) && n.c.every(isNode) ? plain(n.c) : "";
      }
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}
