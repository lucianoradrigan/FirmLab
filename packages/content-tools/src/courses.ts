import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The course handbooks content-tools converts: packs/courses/<id>/source/<main>.

export interface Course {
  readonly id: string;
  readonly main: string;
  readonly title: string;
  readonly subtitle: string;
  readonly edition: string;
  readonly language: string;
  /** How LaTeX numbers it: article (sections 1, 2… across parts) or report (chapter.section). */
  readonly numbering: "article" | "report";
  /** The group holding what comes before the first part or chapter. */
  readonly front: string;
  /**
   * TeX put right after \begin{document} for pandoc: the handbook's own macros, written so pandoc
   * understands them (pandoc cannot read the .sty that defines them).
   */
  readonly prelude: string;
  /** Box environments that take their title as an argument (\begin{labbox}{Title}). */
  readonly boxArgs: readonly string[];
  /** Box environments whose title is fixed in the style, not given as an argument. */
  readonly boxTitles: Readonly<Record<string, string>>;
  /** Files whose \definecolor, \colorlet, \usetikzlibrary lines the TikZ drawings need. */
  readonly styleFiles: readonly string[];
}

/**
 * Third-party images left out of the repo (THIRD_PARTY_NOTICES.md): shown as a cited placeholder.
 * The list is packs/courses/excluded-media.txt, shared with the PDF build (theory-pdf.sh).
 */
export const EXCLUDED_MEDIA: readonly RegExp[] = readFileSync(
  fileURLToPath(new URL("../../../packs/courses/excluded-media.txt", import.meta.url)),
  "utf8",
)
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => new RegExp(line));

export const COURSES: readonly Course[] = [
  {
    id: "firmware-v9",
    main: "main.tex",
    title: "Embedded Systems and Firmware Engineering Handbook",
    subtitle: "Volume II · ESP32-S3, STM32G474RE and Raspberry Pi",
    edition: "v9",
    language: "en",
    numbering: "article",
    front: "Before you start",
    prelude: "",
    boxArgs: ["labbox", "infobox", "warningbox"],
    boxTitles: {},
    styleFiles: ["main.tex"],
  },
  {
    id: "pcb-v12",
    main: "main.tex",
    title: "PCB Design Engineering Handbook",
    subtitle: "Volume I · from circuit to manufactured board, in KiCad",
    edition: "v12",
    language: "en",
    numbering: "report",
    front: "Front matter",
    prelude: String.raw`
\newcommand{\handbookfigure}[3][]{\begin{figure}\includegraphics{#2}\caption{#3}\end{figure}}
\newcommand{\smallsource}[1]{\par\emph{#1}\par}
\newcommand{\chapterlevel}[1]{\par\emph{#1}\par}
\newcommand{\levelcore}{\textbf{CORE}}
\newcommand{\levelintermediate}{\textbf{INTERMEDIATE}}
\newcommand{\leveladvanced}{\textbf{ADVANCED}}
\newcommand{\checkmarkitem}{\item}
\newcommand{\KiCadShotSlot}[3]{\includegraphics{assets/kicad_tutorials/#1.png}}
`,
    boxArgs: ["infobox"],
    boxTitles: {
      learningoutcomes: "Learning outcomes",
      engineeringrule: "Engineering rule",
      commonmistake: "Common mistake",
      kicadbox: "KiCad",
      labtask: "Lab task",
      checkdesign: "Check your design",
      advancedtopic: "Advanced topic · awareness",
      whybox: "Why?",
    },
    styleFiles: ["handbook.sty"],
  },
];

export function courseById(id: string): Course {
  const course = COURSES.find((c) => c.id === id);
  if (!course) throw new Error(`unknown course "${id}" (known: ${COURSES.map((c) => c.id).join(", ")})`);
  return course;
}
