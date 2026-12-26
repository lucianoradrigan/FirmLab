import { newId, type Project, parseProject } from "./integration";

// Etapa 13.6: a project as a file (<name>.firmlab.json) to hand in, share or move to another
// browser. The file says what it is and which version of the format, so a later FirmLab can read
// an older one; reading never throws, it says why it could not.

export const PROJECT_FORMAT = "firmlab-project";
export const PROJECT_VERSION = 1;
export const PROJECT_EXTENSION = ".firmlab.json";
/**
 * Línea P, P7.4: the largest file that is read. This browser keeps some 5 MB for the whole site, and a
 * project with thirty saved increments and its programs takes well under this.
 */
export const PROJECT_MAX_CHARS = 2_000_000;

export function projectFile(project: Project): string {
  return `${JSON.stringify({ format: PROJECT_FORMAT, version: PROJECT_VERSION, project }, null, 2)}\n`;
}

/** A file name from the project's name: letters, digits and dashes. */
export function projectFileName(project: Project): string {
  const base = project.name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "project"}${PROJECT_EXTENSION}`;
}

export type ImportResult =
  | { readonly ok: true; readonly project: Project }
  | { readonly ok: false; readonly reason: "tooLarge" | "notJson" | "notProject" | "newerVersion" };

/**
 * The project in a file. It is data: its programs come in as text, and run only when the student presses
 * «Run» on that board, as with their own. One whose id is already here comes in as a copy with a new id, so an
 * import never overwrites the student's own work.
 */
export function readProjectFile(text: string, taken: ReadonlySet<string>, now: Date = new Date()): ImportResult {
  if (text.length > PROJECT_MAX_CHARS) return { ok: false, reason: "tooLarge" };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "notJson" };
  }
  if (typeof raw !== "object" || raw === null || !("format" in raw) || raw.format !== PROJECT_FORMAT) {
    return { ok: false, reason: "notProject" };
  }
  if ("version" in raw && typeof raw.version === "number" && raw.version > PROJECT_VERSION) {
    return { ok: false, reason: "newerVersion" };
  }
  const project = "project" in raw ? parseProject(raw.project) : null;
  if (!project) return { ok: false, reason: "notProject" };
  return { ok: true, project: taken.has(project.id) ? { ...project, id: newId(now) } : project };
}
