// What the student is looking at, described in a few lines for the assistant. The API bounds
// every field (apps/api …/assistant/chat.py ScreenContext); these stay well under its limits.

export const SERIAL_LINES = 30;
const MAX_FIELD = 2800;

const clip = (text: string): string => (text.length > MAX_FIELD ? text.slice(-MAX_FIELD) : text);

/** The last lines of the serial monitor, oldest first. */
export function serialTail(lines: readonly string[], max: number = SERIAL_LINES): string {
  return clip(lines.slice(-max).join("\n"));
}

interface DiagnosticLike {
  readonly file: string;
  readonly line: number;
  readonly severity: string;
  readonly message: string;
}

/** A failed build as compiler-style lines, errors first. */
export function describeBuild(diagnostics: readonly DiagnosticLike[], log: string): string {
  if (diagnostics.length === 0) return clip(log.split("\n").slice(-25).join("\n"));
  const ordered = [...diagnostics].sort((a, b) => Number(b.severity === "error") - Number(a.severity === "error"));
  return clip(ordered.slice(0, 15).map((d) => `${d.file}:${d.line}: ${d.severity}: ${d.message}`).join("\n"));
}

interface CheckPartLike {
  readonly ran: boolean;
  readonly errors?: number;
  readonly warnings?: number;
  readonly violations?: readonly { readonly severity: string; readonly type: string; readonly description: string }[];
}

/** A KiCad ERC/DRC report as counts and its first violations. */
export function describeCheck(project: string, erc: CheckPartLike, drc: CheckPartLike): string {
  const part = (name: string, p: CheckPartLike): string[] => {
    if (!p.ran) return [`${name}: not run`];
    const head = `${name}: ${p.errors ?? 0} errors, ${p.warnings ?? 0} warnings`;
    return [head, ...(p.violations ?? []).slice(0, 8).map((v) => `- ${v.severity} ${v.type}: ${v.description}`)];
  };
  return clip([`Project ${project}`, ...part("ERC", erc), ...part("DRC", drc)].join("\n"));
}

/** The lesson id in a guide route (/lessons/ST-26/code → ST-26), or "". */
export function lessonOfRoute(pathname: string): string {
  return /^\/lessons\/([^/]+)/.exec(pathname)?.[1] ?? "";
}
