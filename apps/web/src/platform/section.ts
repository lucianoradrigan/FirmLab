import { type Seccion, SECCIONES } from "@firmlab/pack-schema/nivel";
import { createPersistentStore, safeStorage, useStore } from "@/lib/storage";

// Etapa 24.1: the platform's two sections. Universidad is every page as it was; Colegio lives under
// #/colegio/…. The section on screen comes from the address, so links keep working; what is kept is
// the reader's choice on the welcome page (which section the start page opens), and a course server
// or a launcher can fix one section for everybody (local-config.json, `section`). With a fixed
// section the other one's tab is not shown and its pages lead back to this one.

export const COLEGIO_PATH = "/colegio";
/** Universidad's start page: the platform overview, where it always was. */
export const UNIVERSIDAD_PATH = "/";
/** Etapa 28.1.3: the front page, always (the logo leads here). "/" shows it too, before a choice. */
export const HOME_PATH = "/inicio";
/** The welcome page of 24.1, replaced by the front page: old links lead there. */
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

/** Pages that belong to both sections: help, settings and the front page. */
const SHARED = [/^\/help(\/|$)/, /^\/settings(\/|$)/, new RegExp(`^(${WELCOME_PATH}|${HOME_PATH})$`)];

/** A section's start page. */
export const sectionStart = (section: Seccion): string => (section === "colegio" ? COLEGIO_PATH : UNIVERSIDAD_PATH);

/**
 * Whether `pathname` shows the front page: /inicio always, and the start page "/" to whoever has not
 * chosen a section yet. With a section fixed by the course there is no front page: it goes to it.
 */
export const showsPortada = (pathname: string, fixedNow: Seccion | null, chosenNow: Seccion | null): boolean =>
  !fixedNow && (pathname === HOME_PATH || (pathname === UNIVERSIDAD_PATH && chosenNow === null));

/**
 * Where the reader should go instead of `pathname`, or null to stay: the start page shows the
 * front page the first time and then opens the chosen section; with a fixed section, the other
 * section's pages (and the front page) lead to this one's start.
 */
export function sectionRedirect(pathname: string, fixedNow: Seccion | null, chosenNow: Seccion | null): string | null {
  if (pathname === WELCOME_PATH) return fixedNow ? sectionStart(fixedNow) : HOME_PATH;
  if (pathname === HOME_PATH) return fixedNow ? sectionStart(fixedNow) : null;
  if (SHARED.some((re) => re.test(pathname))) return null;
  const here = sectionOfPath(pathname);
  if (fixedNow && here !== fixedNow) return sectionStart(fixedNow);
  // The start page: the front page before a choice (shown in place), the chosen section after.
  if (pathname === UNIVERSIDAD_PATH && !fixedNow && chosenNow === "colegio") return COLEGIO_PATH;
  return null;
}
