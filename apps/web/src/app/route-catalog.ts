import type { Nivel } from "@firmlab/pack-schema/nivel";
import { COLEGIO_PARTS, COLEGIO_PROJECT_IDS, placeOf } from "@/content/colegio/ids";
import type { CourseIndex } from "@firmlab/pack-schema/theory";
import { RESOURCES_PATH, STUDY_PATH } from "@/content/study";
import { TRACKS } from "@/content/tracks";
import type { Board } from "@/domain/board";
import type { ActiveLesson, LessonEntry } from "@/domain/lesson";
import { PCB_COURSE, tutorialsOf } from "@/domain/pcb/tutorials";
import { BLOCKS } from "@/domain/power/blocks";
import { HELP_IDS, helpPage } from "@/features/help/help-pages";
import { CALCULATORS } from "@/features/pcb/calculators";
import { protocolPath } from "@/features/protocols/paths";
import { protocolList } from "@/platform/protocol-registry";
import { texTitle } from "@/domain/tex-title";

// The route catalog (packs/routes/catalog.json): every page of the platform that PhD Radrigan may link
// to, with its title and a line about it in English and Spanish, and the boards it is for. The
// assistant indexes it, so retrieval can return pages, and checks every link it gives against it.
// Built here from the web's own content; route-catalog.test.ts keeps the committed file current.

export interface CatalogEntry {
  /** A hash-router path, without "#": "/lessons/ST-26", "/theory/firmware-v9/<unit>". */
  readonly route: string;
  readonly kind: "page" | "lesson" | "code" | "theory" | "tutorial" | "calculator" | "board" | "help";
  readonly title: { readonly en: string; readonly es: string };
  readonly text: { readonly en: string; readonly es: string };
  /** The boards it is about or written for; absent: any board. */
  readonly boards?: readonly string[];
  /** Etapa 24.1: the section the page belongs to (absent: Universidad). The tutor's Colegio search uses only colegio and ambos. */
  readonly nivel?: Nivel;
}

/** A fixed-language t(): keys are built from data here, so they are plain strings. */
export type Translate = (key: string, options?: Readonly<Record<string, unknown>>) => string;

export interface CatalogInput {
  readonly t: { readonly en: Translate; readonly es: Translate };
  readonly lessons: { readonly en: readonly LessonEntry[]; readonly es: readonly LessonEntry[] };
  readonly courses: readonly CourseIndex[];
  readonly boards: readonly Board[];
}

const PAGES = [
  { route: "/", key: "home" },
  { route: STUDY_PATH, key: "study" },
  { route: RESOURCES_PATH, key: "resources" },
  { route: "/lessons", key: "labs" },
  { route: "/lessons/guided", key: "guided" },
  { route: "/lessons/projects", key: "integration" },
  { route: "/lessons/protocols", key: "protocols" },
  { route: "/boards", key: "boards" },
  { route: "/boards/new", key: "addBoard" },
  { route: "/boards/power", key: "power" },
  { route: "/circuits", key: "circuits" },
  { route: "/circuits/minimal", key: "circuitsMinimal" },
  { route: "/circuits/power", key: "circuitsPower" },
  { route: "/datasheet", key: "datasheet" },
  { route: "/theory", key: "theory" },
  { route: "/pcb", key: "pcb" },
  { route: "/pcb/tutorials", key: "pcbTutorials" },
  { route: "/pcb/calculators", key: "calculators" },
  { route: "/pcb/exercises", key: "pcbExercises" },
  { route: "/pcb/faults", key: "pcbFaults" },
  { route: "/pcb/reference", key: "reference" },
  { route: "/pcb/check", key: "check" },
  { route: "/pcb/parts", key: "parts" },
  { route: "/parts/chip", key: "ownChip" },
  { route: "/help", key: "help" },
  { route: "/settings", key: "settings" },
] as const;

// Etapa 24.5: Colegio's pages, for its own tutor (nivel "colegio"). «Para docentes» is left out:
// the students' tutor does not send them to the plans and the solutions.
const COLEGIO_PAGES = [
  { route: "/colegio", key: "panel" },
  { route: "/colegio/proyectos", key: "projects" },
  { route: "/colegio/crea", key: "create" },
  { route: "/colegio/piezas", key: "parts" },
] as const;
const UNO = "arduino-uno-r3";

const both = (f: (lang: "en" | "es") => string) => ({ en: f("en"), es: f("es") });
const plain = (s: string) => s.replace(/<[^>]+>/g, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();

export function buildRouteCatalog({ t, lessons, courses, boards }: CatalogInput): CatalogEntry[] {
  const out: CatalogEntry[] = PAGES.map(({ route, key }) => ({
    route,
    kind: "page",
    title: both((l) => t[l](`catalog.pages.${key}.title`)),
    text: both((l) => t[l](`catalog.pages.${key}.text`)),
  }));

  const boardsOfTrack = (track: string) => boards.filter((b) => (b.tracks as readonly string[]).includes(track)).map((b) => b.id);
  const es = new Map(lessons.es.map((l) => [l.id, l]));
  for (const track of TRACKS) {
    for (const id of track.lessonIds) {
      const en = lessons.en.find((l): l is ActiveLesson => l.id === id && l.kind === "lesson");
      if (!en) continue;
      const loc = es.get(id);
      const esLesson = loc?.kind === "lesson" ? loc : en;
      const forBoards = boardsOfTrack(track.id);
      const title = { en: `${id} ${en.heading}`, es: `${id} ${esLesson.heading}` };
      const goal = { en: plain(en.goal ?? en.title), es: plain(esLesson.goal ?? esLesson.title) };
      const trackTitle = both((l) => t[l](`tracks.${track.id}.title`));
      out.push({
        route: `/lessons/${id}`,
        kind: "lesson",
        title,
        text: { en: `${trackTitle.en}. ${goal.en}`, es: `${trackTitle.es}. ${goal.es}` },
        boards: forBoards,
      });
      if (en.code || en.cmd || en.variants?.some((v) => v.code || v.cmd))
        out.push({
          route: `/lessons/${id}/code`,
          kind: "code",
          title: both((l) => t[l]("catalog.code", { lesson: l === "en" ? title.en : title.es })),
          text: both((l) => t[l]("catalog.codeText")),
          boards: forBoards,
        });
    }
  }

  for (const course of courses) {
    for (const group of course.groups)
      for (const unit of group.units) {
        const name = `${unit.n ? `${unit.n} ` : ""}${texTitle(unit.title)}`;
        out.push({
          route: `/theory/${course.id}/${unit.id}`,
          kind: "theory",
          title: { en: name, es: name },
          text: both((l) => t[l]("catalog.theory", { book: course.title, part: texTitle(group.title) })),
        });
      }
    if (course.id === PCB_COURSE)
      for (const tut of tutorialsOf(course))
        out.push({
          route: `/pcb/tutorials/${tut.unit.id}`,
          kind: "tutorial",
          title: { en: tut.short, es: tut.short },
          text: both((l) => t[l](`catalog.tutorial.${tut.kind}`, { n: tut.n ?? "" })),
        });
  }

  for (const calc of CALCULATORS)
    out.push({
      route: `/pcb/calculators/${calc.id}`,
      kind: "calculator",
      title: both((l) => t[l](`calc.${calc.id}.title`, { ns: "pcb" })),
      text: both((l) => t[l](`calc.${calc.id}.intro`, { ns: "pcb" })),
    });

  for (const block of BLOCKS)
    out.push({
      route: `/circuits/power/${block.id}`,
      kind: "page",
      title: both((l) => t[l](`power.${block.id}.title`, { ns: "circuits" })),
      text: both((l) => t[l](`power.${block.id}.card`, { ns: "circuits" })),
    });

  for (const board of boards)
    out.push({
      route: `/boards/${board.id}`,
      kind: "board",
      title: { en: board.name, es: board.name },
      text: both((l) => t[l]("catalog.board", { vendor: board.vendor, mcu: board.display.variant })),
      boards: [board.id],
    });

  for (const p of protocolList())
    out.push({ route: protocolPath(p.id), kind: "page", title: p.name, text: p.summary });

  for (const id of HELP_IDS) {
    const en = helpPage(id, "en");
    const esPage = helpPage(id, "es");
    if (en && esPage)
      out.push({ route: `/help/${id}`, kind: "help", title: { en: en.title, es: esPage.title }, text: { en: en.summary, es: esPage.summary } });
  }

  for (const { route, key } of COLEGIO_PAGES)
    out.push({
      route,
      kind: "page",
      title: both((l) => t[l](`section.nav.${key}.label`)),
      text: both((l) => t[l](`section.nav.${key}.hint`)),
      nivel: "colegio",
    });
  out.push({
    route: "/colegio/glosario",
    kind: "page",
    title: both((l) => t[l]("glossary.title", { ns: "colegio" })),
    text: both((l) => t[l]("glossary.lead", { ns: "colegio" })),
    nivel: "colegio",
  });
  COLEGIO_PROJECT_IDS.forEach((id) =>
    out.push({
      route: `/colegio/proyectos/${id}`,
      kind: "lesson",
      title: both((l) => `${placeOf(id).extra ? "" : `${placeOf(id).n}. `}${t[l](`projects.${id}.title`, { ns: "colegio" })}`),
      text: both((l) => plain(t[l](`projects.${id}.goal`, { ns: "colegio" }))),
      boards: [UNO],
      nivel: "colegio",
    }),
  );
  for (const id of COLEGIO_PARTS)
    out.push({
      route: `/colegio/piezas/${id}`,
      kind: "page",
      title: both((l) => t[l](`catalog.${id}.name`, { ns: "integration" })),
      text: both((l) => t[l](`parts.${id}.what`, { ns: "colegio" })),
      nivel: "colegio",
    });
  return out;
}

/** Whether a link (hash path, maybe with a query or "#") names a page in the catalog. */
export function inCatalog(catalog: readonly CatalogEntry[], href: string): boolean {
  const path = href.replace(/^#/, "").split(/[?#]/)[0] ?? "";
  return catalog.some((e) => e.route === path);
}
