import type { LabKit } from "@firmlab/pack-schema/lab-kit";

// Línea P, P6: what a lab's kit needs worked out: its table, the faulty program, its evidence in the
// reader's language and the report's template. Pure: no React, no files.
export type KitLang = "en" | "es";
export type Cell = number | string;

export function parseCsv(csv: string): { head: string[]; rows: Cell[][] } {
  const [first = "", ...rest] = csv.trim().split("\n");
  return { head: first.split(","), rows: rest.map((line) => line.split(",").map((v) => (v !== "" && Number.isFinite(Number(v)) && !v.startsWith("0x") ? Number(v) : v))) };
}

/** One column against another, for the chart: only the rows where both are numbers. */
export function points(table: { head: string[]; rows: Cell[][] }, x: string, y: string): (readonly [number, number])[] {
  const [i, j] = [table.head.indexOf(x), table.head.indexOf(y)];
  return table.rows.flatMap((row) => {
    const [a, b] = [row[i], row[j]];
    return typeof a === "number" && typeof b === "number" ? [[a, b] as const] : [];
  });
}

/** The program with its hidden fault. The change must be possible in one place only: otherwise it is not that program. */
export function faulty(source: string, fault: Pick<LabKit["fault"], "find" | "change">): string {
  const parts = source.split(fault.find);
  if (parts.length !== 2) throw new Error(`the fault's text appears ${parts.length - 1} times`);
  return parts.join(fault.change);
}

export interface EvidenceLine {
  readonly note: boolean;
  readonly text: string;
}
/** The monitor's lines as they came out; those starting with «#» are notes, «# español | English». */
export function evidenceLines(text: string, lang: KitLang): EvidenceLine[] {
  return text
    .trimEnd()
    .split("\n")
    .map((line) => {
      if (!line.startsWith("# ")) return { note: false, text: line };
      const [es = "", en = es] = line.slice(2).split(" | ");
      return { note: true, text: lang === "es" ? es : en };
    });
}

/** The rubric's levels are worth 3, 2 and 1. */
export const RUBRIC_POINTS = [3, 2, 1] as const;

export interface ReportWords {
  readonly name: string;
  readonly date: string;
  readonly before: string;
  readonly setup: string;
  readonly setupHint: string;
  readonly data: string;
  readonly dataHint: string;
  readonly diagnosis: string;
  readonly diagnosisRows: readonly string[];
  readonly conclusion: string;
  readonly conclusionHint: string;
}
/** The report to fill in, as Markdown. */
export function reportTemplate(kit: LabKit, title: string, lang: KitLang, w: ReportWords): string {
  const lines = [`# ${kit.id} · ${title}`, "", `${w.name}: `, `${w.date}: `, "", `## ${w.before}`, ""];
  kit.questions.forEach((q, i) => lines.push(`${i + 1}. ${q.ask[lang]}`, "", "   ", ""));
  lines.push(`## ${w.setup}`, "", `_${w.setupHint}_`, "", `## ${w.data}`, "", kit.data.ask[lang], "", `_${w.dataHint}_`, "", `## ${w.diagnosis}`, "", kit.fault.symptom[lang], "");
  for (const row of w.diagnosisRows) lines.push(`- ${row}: `);
  lines.push("", `## ${w.conclusion}`, "", `_${w.conclusionHint}_`, "");
  return lines.join("\n");
}
