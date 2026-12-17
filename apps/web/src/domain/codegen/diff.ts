// Etapa 20.4: the student decides what to take from the generated code, line by line. A plain LCS
// diff of two texts by lines: enough for files of a few hundred lines.

export type DiffLine = { readonly op: "same" | "add" | "del"; readonly text: string };

export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const n = a.length;
  const m = b.length;
  // lcs[i][j]: the longest common run of a[i..] and b[j..].
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    const row = lcs[i] ?? [];
    const next = lcs[i + 1] ?? [];
    for (let j = m - 1; j >= 0; j--) row[j] = a[i] === b[j] ? (next[j + 1] ?? 0) + 1 : Math.max(next[j] ?? 0, row[j + 1] ?? 0);
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ op: "same", text: a[i] ?? "" });
      i++;
      j++;
    } else if ((lcs[i + 1]?.[j] ?? 0) >= (lcs[i]?.[j + 1] ?? 0)) out.push({ op: "del", text: a[i++] ?? "" });
    else out.push({ op: "add", text: b[j++] ?? "" });
  }
  while (i < n) out.push({ op: "del", text: a[i++] ?? "" });
  while (j < m) out.push({ op: "add", text: b[j++] ?? "" });
  return out;
}

/** How many lines change: added and removed. */
export const diffSize = (d: readonly DiffLine[]): { add: number; del: number } => ({
  add: d.filter((x) => x.op === "add").length,
  del: d.filter((x) => x.op === "del").length,
});
