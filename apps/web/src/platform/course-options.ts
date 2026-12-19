// Etapa 28.1.2: options a course fixes for everybody in local-config.json, next to the section: for
// now, whether Colegio offers «Build it for me» (a teacher who wants the students to build may hide
// it). Set at start-up by platform/services.ts; null: the course says nothing (the default applies).

let buildForMe: boolean | null = null;

/** "no", "false", "0" or "off" hide it; "si", "sí", "yes", "true", "1" or "on" show it; anything else: null. */
export function parseSwitch(raw: unknown): boolean | null {
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : raw;
  if (v === false || v === "no" || v === "false" || v === "0" || v === "off") return false;
  if (v === true || v === "si" || v === "sí" || v === "yes" || v === "true" || v === "1" || v === "on") return true;
  return null;
}

export function setCourseBuildForMe(v: boolean | null): void {
  buildForMe = v;
}

/** What the course fixed for «Build it for me», or null. */
export const courseBuildForMe = (): boolean | null => buildForMe;
