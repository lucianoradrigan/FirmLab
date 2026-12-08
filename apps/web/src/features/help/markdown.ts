// The help pages' Markdown (docs/help/<lang>/<id>.md), parsed to a small tree that React draws:
// no HTML, no innerHTML. Front matter (title, summary), ## and ### headings, paragraphs, - and 1.
// lists, **bold**, `code` and [links](#/route). Pure, so it is tested without a browser.

export type Inline =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "strong"; readonly text: string }
  | { readonly kind: "code"; readonly text: string }
  | { readonly kind: "link"; readonly text: string; readonly href: string };

export type Block =
  | { readonly kind: "h2"; readonly text: string; readonly id: string }
  | { readonly kind: "h3"; readonly text: string; readonly id: string }
  | { readonly kind: "p"; readonly inlines: readonly Inline[] }
  | { readonly kind: "ul" | "ol"; readonly items: readonly (readonly Inline[])[] };

export interface HelpDoc {
  readonly title: string;
  readonly summary: string;
  readonly blocks: readonly Block[];
}

const INLINE = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function inlines(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    if (m[1] !== undefined) out.push({ kind: "strong", text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: "code", text: m[2] });
    else if (m[3] !== undefined && m[4] !== undefined) out.push({ kind: "link", text: m[3], href: m[4] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}

const anchor = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function parseHelp(source: string): HelpDoc {
  const text = source.replace(/\r\n/g, "\n");
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
  const meta = new Map(
    (front?.[1] ?? "").split("\n").flatMap((line) => {
      const i = line.indexOf(":");
      return i > 0 ? [[line.slice(0, i).trim(), line.slice(i + 1).trim()] as const] : [];
    }),
  );
  const body = front ? text.slice(front[0].length) : text;
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { kind: "ul" | "ol"; items: string[] } | null = null;
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", inlines: inlines(para.join(" ")) });
    para = [];
    if (list) blocks.push({ kind: list.kind, items: list.items.map(inlines) });
    list = null;
  };
  for (const raw of body.split("\n")) {
    const line = raw.trimEnd();
    const heading = /^(#{2,3})\s+(.*)$/.exec(line);
    const bullet = /^-\s+(.*)$/.exec(line);
    const numbered = /^\d+\.\s+(.*)$/.exec(line);
    if (!line.trim()) flush();
    else if (heading?.[1] && heading[2] !== undefined) {
      flush();
      blocks.push({ kind: heading[1].length === 2 ? "h2" : "h3", text: heading[2], id: anchor(heading[2]) } as Block);
    } else if (bullet?.[1] !== undefined || numbered?.[1] !== undefined) {
      const kind = bullet ? "ul" : "ol";
      if (para.length || (list && list.kind !== kind)) flush();
      list ??= { kind, items: [] };
      list.items.push(bullet?.[1] ?? numbered?.[1] ?? "");
    } else if (list && /^\s+\S/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else {
      if (list) flush();
      para.push(line.trim());
    }
  }
  flush();
  return { title: meta.get("title") ?? "", summary: meta.get("summary") ?? "", blocks };
}

/** Every link target of a page (for the route-catalog check). */
export const linksOf = (doc: HelpDoc): string[] =>
  doc.blocks.flatMap((b) =>
    (b.kind === "p" ? [b.inlines] : b.kind === "ul" || b.kind === "ol" ? b.items : []).flatMap((line) =>
      line.flatMap((i) => (i.kind === "link" ? [i.href] : [])),
    ),
  );
