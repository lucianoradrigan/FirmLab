// An answer cites its sources as [n] or [1, 3]. The panel turns each number into a link, so the
// student can open the section; a number outside the list stays plain text.

export type AnswerSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "cite"; readonly n: number };

const CITATION = /\[(\d{1,2}(?:\s*[,;]\s*\d{1,2})*)\]/g;

export function segmentAnswer(answer: string, sources: number): AnswerSegment[] {
  const out: AnswerSegment[] = [];
  let last = 0;
  const pushText = (text: string) => {
    if (!text) return;
    const previous = out.at(-1);
    if (previous?.kind === "text") out[out.length - 1] = { kind: "text", text: previous.text + text };
    else out.push({ kind: "text", text });
  };
  for (const match of answer.matchAll(CITATION)) {
    const numbers = (match[1] ?? "").split(/\s*[,;]\s*/).map(Number);
    if (!numbers.every((n) => n >= 1 && n <= sources)) continue;
    pushText(answer.slice(last, match.index));
    for (const n of numbers) out.push({ kind: "cite", n });
    last = match.index + match[0].length;
  }
  pushText(answer.slice(last));
  return out;
}

/** The numbers an answer cites, in order of first use (what the server reports in `done`). */
export function citedNumbers(answer: string, sources: number): number[] {
  const seen: number[] = [];
  for (const s of segmentAnswer(answer, sources)) {
    if (s.kind === "cite" && !seen.includes(s.n)) seen.push(s.n);
  }
  return seen;
}

/** A source's breadcrumb without the book's name: its last two levels ("80 ST-26… › 80.4 Code walkthrough"). */
export function shortTitle(title: string): string {
  return title.split(" › ").slice(-2).join(" › ");
}
