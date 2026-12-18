import { type Seccion, SECCIONES } from "@firmlab/pack-schema/nivel";
import { createPersistentStore, safeStorage, useStore } from "@/lib/storage";

// Etapa 24.1: the platform's two sections. Universidad is every page as it was; Colegio lives under
// #/colegio/…. The section on screen comes from the address, so links keep working; what is kept is
// the reader's choice on the welcome page (which section the start page opens), and a course server
// or a launcher can fix one section for everybody (local-config.json, `section`). With a fixed
// section the other one's tab is not shown and its pages lead back to this one.

export const COLEGIO_PATH = "/colegio";
export const WELCOME_PATH = "/bienvenida";

const chosen = createPersistentStore<unknown>("firmlab-section", "");
let fixed: Seccion | null = null;

const isSeccion = (v: unknown): v is Seccion => typeof v === "string" && (SECCIONES as readonly string[]).includes(v);

/** A section name from a config file, or null when it is empty or not one. */
export const parseSeccion = (raw: unknown): Seccion | null => {
  const text = typeof raw === "string" ? raw.trim().toLowerCase() : raw;
  return isSeccion(text) ? text : null;
};

/** Set from local-config.json at start-up (platform/services.ts). */
export function setFixedSection(section: Seccion | null): void {
  fixed = section;
}

/** The section the course fixed for everybody, or null when the reader may choose. */
export const fixedSection = (): Seccion | null => fixed;

/** Progress saved before Etapa 24: whoever has it was using Universidad (the only section then). */
const EARLIER_PROGRESS = ["esp-lesson", "esp-ticks"];

/**
 * The reader's choice on the welcome page, or null before they chose. A reader with progress from
 * before the sections existed is a Universidad reader: they are not asked.
 */
export function chosenSection(): Seccion | null {
  const value = chosen.get();
  if (isSeccion(value)) return value;
  return EARLIER_PROGRESS.some((key) => safeStorage.read<unknown>(key, null) !== null) ? "universidad" : null;
}

export function chooseSection(section: Seccion): void {
  chosen.set(section);
}

export function useChosenSection(): Seccion | null {
  const value = useStore(chosen);
  return isSeccion(value) ? value : null;
}

/** The section a page belongs to, from its path. */
export const sectionOfPath = (pathname: string): Seccion =>
  pathname === COLEGIO_PATH || pathname.startsWith(`${COLEGIO_PATH}/`) ? "colegio" : "universidad";

/** Pages that belong to both sections: help, settings and the welcome page itself. */
const SHARED = [/^\/help(\/|$)/, /^\/settings(\/|$)/, new RegExp(`^${WELCOME_PATH}$`)];

/**
 * Where the reader should go instead of `pathname`, or null to stay: the start page opens the
 * welcome page the first time and then the chosen section; with a fixed section, the other
 * section's pages lead to this one's start.
 */
export function sectionRedirect(pathname: string, fixedNow: Seccion | null, chosenNow: Seccion | null): string | null {
  if (SHARED.some((re) => re.test(pathname))) {
    if (pathname === WELCOME_PATH && fixedNow) return fixedNow === "colegio" ? COLEGIO_PATH : "/";
    return null;
  }
  const here = sectionOfPath(pathname);
  if (fixedNow && here !== fixedNow) return fixedNow === "colegio" ? COLEGIO_PATH : "/";
  if (pathname === "/" && !fixedNow) {
    if (chosenNow === null) return WELCOME_PATH;
    if (chosenNow === "colegio") return COLEGIO_PATH;
  }
  return null;
}
