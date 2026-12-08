// The model writes light markdown: **bold** and `code`. The panel shows those two and leaves
// every other character as written (lists and line breaks keep their shape with pre-wrap).

export type Mark =
  | { readonly kind: "plain"; readonly text: string }
  | { readonly kind: "strong"; readonly text: string }
  | { readonly kind: "code"; readonly text: string };

const MARK = /\*\*([^*\n]+)\*\*|`([^`\n]+)`/g;

export function inlineMarks(text: string): Mark[] {
  const out: Mark[] = [];
  let last = 0;
  for (const m of text.matchAll(MARK)) {
    if (m.index > last) out.push({ kind: "plain", text: text.slice(last, m.index) });
    out.push(m[1] !== undefined ? { kind: "strong", text: m[1] } : { kind: "code", text: m[2] ?? "" });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "plain", text: text.slice(last) });
  return out;
}
