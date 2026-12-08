// Etapa 11.6: an answer may hold one short example in a fenced block. The panel shows the prose
// with its citations and the block as highlighted code with the "Example" label. A block that is
// still streaming (no closing fence yet) is shown as it grows.

export type AnswerPart =
  | { readonly kind: "prose"; readonly text: string }
  | { readonly kind: "code"; readonly language: CodeLanguage; readonly code: string; readonly closed: boolean };

export type CodeLanguage = "cpp" | "python" | "shell" | "text";

const FENCE = /^\s*(```|~~~)\s*([\w+#-]*)\s*$/;

export function languageOf(tag: string): CodeLanguage {
  const t = tag.toLowerCase();
  if (["c", "cpp", "c++", "h", "hpp", "ino", "arduino"].includes(t)) return "cpp";
  if (["py", "python", "python3"].includes(t)) return "python";
  if (["sh", "bash", "shell", "console", "zsh"].includes(t)) return "shell";
  return "text";
}

export function splitAnswer(answer: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let prose: string[] = [];
  let code: string[] | null = null;
  let language: CodeLanguage = "text";
  const flushProse = () => {
    const text = prose.join("\n");
    if (text.trim()) parts.push({ kind: "prose", text: text.replace(/^\n+|\n+$/g, "") });
    prose = [];
  };
  for (const line of answer.split("\n")) {
    const fence = FENCE.exec(line);
    if (code === null && fence) {
      flushProse();
      code = [];
      language = languageOf(fence[2] ?? "");
    } else if (code !== null && fence) {
      parts.push({ kind: "code", language, code: code.join("\n"), closed: true });
      code = null;
    } else if (code !== null) {
      code.push(line);
    } else {
      prose.push(line);
    }
  }
  if (code !== null) parts.push({ kind: "code", language, code: code.join("\n"), closed: false });
  flushProse();
  return parts;
}
