import { type HelpDoc, parseHelp } from "./markdown";

// The platform help (docs/help/<lang>/<id>.md): bundled as text, parsed on use. English is the
// source; a language without a page falls back to it.

const SOURCES = import.meta.glob<string>("../../../../../docs/help/*/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
});

const byLang = new Map<string, Map<string, string>>();
for (const [path, text] of Object.entries(SOURCES)) {
  const m = /\/help\/([a-z]{2})\/([a-z0-9-]+)\.md$/.exec(path);
  if (!m?.[1] || !m[2]) continue;
  const pages = byLang.get(m[1]) ?? new Map<string, string>();
  pages.set(m[2], text);
  byLang.set(m[1], pages);
}

/** The help pages, in reading order. */
export const HELP_IDS: readonly string[] = [
  "choosing-a-board",
  "running-a-lab",
  "simulated-or-emulated",
  "theory-reader",
  "pcb-tutorials",
  "pcb-check",
  "adding-a-board",
  "assistant",
].filter((id) => byLang.get("en")?.has(id));

export const helpLanguages = (): readonly string[] => [...byLang.keys()];
export const helpIdsIn = (lang: string): readonly string[] => [...(byLang.get(lang)?.keys() ?? [])];

/** One help page in a language (English when that language has none). */
export function helpPage(id: string, lang: string): HelpDoc | null {
  const text = byLang.get(lang.split("-")[0] ?? "en")?.get(id) ?? byLang.get("en")?.get(id);
  return text === undefined ? null : parseHelp(text);
}
