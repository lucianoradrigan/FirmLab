import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CourseIndexSchema, CourseTranslationSchema, type Inline, type Unit, UnitSchema } from "@firmlab/pack-schema/theory";
import { describe, expect, it } from "vitest";
import { COURSES } from "./courses.ts";
import {
  fixedParts,
  fromMarkup,
  parseUnitTranslation,
  textsOf,
  toMarkup,
  translatedTitles,
  translateUnit,
  translationProblems,
} from "./translate.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

const paragraph: Inline[] = [
  { t: "text", v: "Use 5 * 2 and " },
  { t: "b", c: [{ t: "text", v: "Design " }, { t: "math", v: "\\rightarrow" }, { t: "text", v: " Rules" }] },
  { t: "text", v: " in " },
  { t: "code", v: "a_b" },
  { t: "text", v: ", see " },
  { t: "xref", c: [{ t: "text", v: "7.7" }], unit: "budget", anchor: "sec-budget" },
];
const unit: Unit = {
  course: "c",
  id: "u",
  group: "g",
  title: "Rules",
  words: 9,
  blocks: [
    { t: "p", c: paragraph },
    { t: "fig", id: "fig-1", src: "source/a.png", alt: "Two boards", caption: [{ t: "text", v: "Two boards" }] },
    { t: "p", c: [{ t: "math", v: "V=IR" }] },
  ],
  notes: [],
};
const PARAGRAPH = "Use 5 \\* 2 and **Design $\\rightarrow$ Rules** in `a_b`, see [7.7]{1}";
const spanish = {
  unit: "u",
  reviewed: false,
  title: { en: "Rules", es: "Reglas" },
  texts: { [PARAGRAPH]: "Mira [7.7]{1} y usa **Reglas → Diseño** en `a_b`", "Two boards": "Dos placas" },
};

describe("the marks a translator writes", () => {
  it("shows a text on one line and reads it back the same", () => {
    expect(toMarkup(paragraph)).toBe(PARAGRAPH);
    expect(fromMarkup(PARAGRAPH, paragraph)).toEqual(paragraph);
  });

  it("says what is wrong when a mark is not closed or a link has no number", () => {
    expect(() => fromMarkup("**open", [])).toThrow('"**" is missing');
    expect(() => fromMarkup("[text]", paragraph)).toThrow("without its number");
  });

  it("takes formulas, code, links and notes as fixed, and an arrow as text", () => {
    expect(fixedParts(PARAGRAPH)).toEqual(["]{1}", "`a_b`"]);
  });
});

describe("translating a unit", () => {
  it("lists what has words, not the formulas", () => {
    expect(textsOf(unit)).toEqual([PARAGRAPH, "Two boards"]);
  });

  it("puts the Spanish in place and keeps where links go", () => {
    const { unit: es, pending, reviewed } = translateUnit(unit, spanish);
    expect({ title: es.title, pending, reviewed }).toEqual({ title: "Reglas", pending: 0, reviewed: false });
    expect(es.blocks[0]).toMatchObject({ c: [{ t: "text", v: "Mira " }, { t: "xref", unit: "budget", anchor: "sec-budget" }, {}, {}, {}, {}] });
    expect(es.blocks[1]).toMatchObject({ alt: "Dos placas", caption: [{ v: "Dos placas" }] });
    expect(es.blocks[2]).toEqual(unit.blocks[2]);
    expect(translationProblems(unit, spanish)).toEqual([]);
  });

  it("goes back to English, and says so, when the original changes", () => {
    const changed: Unit = {
      ...unit,
      title: "New rules",
      blocks: [{ t: "p", c: [{ t: "text", v: "A new text" }] }, ...unit.blocks.slice(1)],
    };
    const { unit: es, pending } = translateUnit(changed, spanish);
    expect(es.title).toBe("New rules");
    expect(es.blocks[0]).toEqual(changed.blocks[0]);
    expect(pending).toBe(2);
    expect(translationProblems(changed, spanish)).toEqual([
      'the title is now "New rules"',
      "new or changed, translate it: A new text",
      `no longer in the handbook: ${PARAGRAPH}`,
    ]);
  });

  it("notices a formula, a code or a link that changed on the way", () => {
    const wrong = { ...spanish, texts: { ...spanish.texts, [PARAGRAPH]: "Usa `a_c`, mira [7.7]{1}" } };
    expect(translationProblems(unit, wrong)).toEqual([`its formulas, code or links differ: ${PARAGRAPH}`]);
  });
});

describe.each(COURSES.filter((c) => existsSync(join(ROOT, "packs/courses", c.id, "translations/es"))))("the Spanish of $id", (course) => {
  const dir = join(ROOT, "packs/courses", course.id);
  const read = (path: string): unknown => JSON.parse(readFileSync(join(dir, path), "utf8"));
  const index = CourseIndexSchema.parse(read("theory/index.json"));
  const ids = index.groups.flatMap((g) => g.units.map((u) => u.id));
  const units = ids.map((id) => UnitSchema.parse(read(`theory/units/${id}.json`)));
  const translations = ids.map((id) => parseUnitTranslation(read(`translations/es/${id}.json`)));
  const titles = CourseTranslationSchema.parse(read("translations/es/_course.json"));

  // If this fails, the LaTeX changed after it was translated: put the Spanish of the texts it names in
  // translations/es/<unit>.json and run `node packages/content-tools/src/cli.ts translate`.
  it("is that of the handbook as it is today", () => {
    const problems = units.flatMap((u, i) => translationProblems(u, translations[i]!).map((p) => `${u.id}: ${p}`));
    expect(problems).toEqual([]);
    expect(Object.keys(titles.groups).sort()).toEqual(index.groups.map((g) => g.title).sort());
    expect(readdirSync(join(dir, "translations/es")).sort()).toEqual([...ids, "_course"].map((id) => `${id}.json`).sort());
  });

  it("is what theory/es holds", () => {
    const stale = units.filter((u, i) => JSON.stringify(read(`theory/es/units/${u.id}.json`)) !== JSON.stringify(translateUnit(u, translations[i]!)));
    expect(stale.map((u) => u.id)).toEqual([]);
    expect(readdirSync(join(dir, "theory/es/units")).sort()).toEqual(ids.map((id) => `${id}.json`).sort());
    expect(read("theory/es/titles.json")).toEqual(translatedTitles(index, titles, translations));
  });

  it("reads back every text of the handbook as it was", () => {
    const wrong = units.flatMap((u) => textsOf(u).filter((text) => toMarkup(fromMarkup(text, linksOf(text))) !== text));
    expect(wrong).toEqual([]);
  });
});

/** As many links as the text has, to read it without its unit. */
const linksOf = (markup: string): Inline[] =>
  [...markup.matchAll(/\]\{\d+\}/g)].map((_, i) => ({ t: "link", href: `#${i + 1}`, c: [] }));
