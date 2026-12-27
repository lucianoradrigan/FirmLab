import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CourseIndexSchema,
  CourseTitlesSchema,
  CourseTranslationSchema,
  TranslatedUnitSchema,
  UnitSchema,
} from "@firmlab/pack-schema/theory";
import { COURSES, type Course, courseById } from "./courses.ts";
import { convertCourse } from "./convert.ts";
import { countSectioning, flattenCourse } from "./latex.ts";
import { parseUnitTranslation, translatedTitles, translateUnit } from "./translate.ts";

// content-tools prepare|convert|translate [course...]  (see `make theory`)
//   prepare  LaTeX → .cache/theory/<course>/flat.tex and tikz/<hash>.tex (no pandoc needed)
//   convert  .cache/theory/<course>/pandoc.json → packs/courses/<course>/theory/ (and then translate)
//   translate  theory/ + translations/es/ → theory/es/, for a course that has a translation (no pandoc needed)

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const cacheDir = (c: Course) => join(ROOT, ".cache/theory", c.id);
const courseDir = (c: Course) => join(ROOT, "packs/courses", c.id);

function prepare(course: Course) {
  const flat = flattenCourse(course, join(courseDir(course), "source"));
  const dir = cacheDir(course);
  rmSync(join(dir, "tikz"), { recursive: true, force: true });
  mkdirSync(join(dir, "tikz"), { recursive: true });
  writeFileSync(join(dir, "flat.tex"), flat.tex);
  for (const d of flat.tikz) writeFileSync(join(dir, "tikz", `${d.hash}.tex`), d.document);
  writeFileSync(join(dir, "tikz-alt.json"), JSON.stringify(Object.fromEntries(flat.tikz.map((d) => [d.hash, d.alt]))));
  console.log(`${course.id}: ${countSectioning(flat.tex)} sectioning commands, ${flat.tikz.length} TikZ drawings`);
}

function convert(course: Course) {
  const ast: unknown = JSON.parse(readFileSync(join(cacheDir(course), "pandoc.json"), "utf8"));
  const alts: unknown = JSON.parse(readFileSync(join(cacheDir(course), "tikz-alt.json"), "utf8"));
  const tikzAlts = new Map(
    Object.entries(typeof alts === "object" && alts !== null ? alts : {}).filter(
      (e): e is [string, string] => typeof e[1] === "string",
    ),
  );
  const out = convertCourse(course, ast, courseDir(course), tikzAlts);
  const theory = join(courseDir(course), "theory");
  rmSync(join(theory, "units"), { recursive: true, force: true });
  mkdirSync(join(theory, "units"), { recursive: true });
  writeFileSync(join(theory, "index.json"), `${JSON.stringify(CourseIndexSchema.parse(out.index), null, 1)}\n`);
  for (const unit of out.units) {
    writeFileSync(join(theory, "units", `${unit.id}.json`), `${JSON.stringify(UnitSchema.parse(unit))}\n`);
  }
  // Drawings no unit uses any more (the TikZ source changed) go.
  const figures = join(theory, "figures");
  const used = new Set(out.media);
  if (existsSync(figures)) {
    for (const f of readdirSync(figures)) if (!used.has(`theory/figures/${f}`)) rmSync(join(figures, f));
  }
  const expected = countSectioning(readFileSync(join(cacheDir(course), "flat.tex"), "utf8"));
  const { stats } = out.index;
  console.log(
    `${course.id}: ${out.units.length} units in ${out.index.groups.length} groups; ` +
      `sectioning ${stats.sectioning}/${expected}; figures ${stats.figures} + ${stats.tikz} TikZ (${stats.excluded} excluded); ` +
      `${stats.equations} equations, ${stats.tables} tables, ${stats.code} code listings`,
  );
  const counts = new Map<string, number>();
  for (const w of out.warnings) counts.set(w, (counts.get(w) ?? 0) + 1);
  for (const [w, n] of counts) console.warn(`  warning: ${w}${n > 1 ? ` (×${n})` : ""}`);
  if (stats.sectioning !== expected) {
    throw new Error(`${course.id}: ${expected - stats.sectioning} LaTeX sections did not arrive`);
  }
}

function translate(course: Course) {
  const from = join(courseDir(course), "translations/es");
  if (!existsSync(from)) return;
  const theory = join(courseDir(course), "theory");
  const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
  const index = CourseIndexSchema.parse(read(join(theory, "index.json")));
  const out = join(theory, "es/units");
  mkdirSync(out, { recursive: true });
  const translations = index.groups
    .flatMap((g) => g.units)
    .filter((u) => existsSync(join(from, `${u.id}.json`)))
    .map((u) => parseUnitTranslation(read(join(from, `${u.id}.json`))));
  let pending = 0;
  for (const translation of translations) {
    const unit = UnitSchema.parse(read(join(theory, "units", `${translation.unit}.json`)));
    const done = TranslatedUnitSchema.parse(translateUnit(unit, translation));
    pending += done.pending;
    writeFileSync(join(out, `${unit.id}.json`), `${JSON.stringify(done)}\n`);
  }
  const kept = new Set(translations.map((t) => `${t.unit}.json`));
  for (const f of readdirSync(out)) if (!kept.has(f)) rmSync(join(out, f));
  const titles = translatedTitles(index, CourseTranslationSchema.parse(read(join(from, "_course.json"))), translations);
  writeFileSync(join(theory, "es/titles.json"), `${JSON.stringify(CourseTitlesSchema.parse(titles), null, 1)}\n`);
  console.log(`${course.id}: ${translations.length} units in Spanish, ${pending} texts pending`);
}

const [command, ...ids] = process.argv.slice(2);
const courses = ids.length ? ids.map(courseById) : COURSES;
if (command === "prepare") courses.forEach(prepare);
else if (command === "convert") {
  courses.forEach(convert);
  courses.forEach(translate);
} else if (command === "translate") courses.forEach(translate);
else {
  console.error("usage: content-tools prepare|convert|translate [course...]");
  process.exit(2);
}
