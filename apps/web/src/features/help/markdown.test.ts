import { describe, expect, it } from "vitest";
import { HELP_IDS, helpIdsIn, helpLanguages, helpPage } from "./help-pages";
import { inlines, linksOf, parseHelp } from "./markdown";

describe("help Markdown", () => {
  it("reads front matter, headings, paragraphs and lists", () => {
    const doc = parseHelp("---\ntitle: T\nsummary: S\n---\n## One two\n\nA **b** `c`\nd.\n\n- x\n- y [l](#/pcb)\n\n1. first\n2. second\n");
    expect(doc.title).toBe("T");
    expect(doc.summary).toBe("S");
    expect(doc.blocks).toEqual([
      { kind: "h2", text: "One two", id: "one-two" },
      { kind: "p", inlines: inlines("A **b** `c` d.") },
      { kind: "ul", items: [inlines("x"), inlines("y [l](#/pcb)")] },
      { kind: "ol", items: [inlines("first"), inlines("second")] },
    ]);
    expect(linksOf(doc)).toEqual(["#/pcb"]);
  });

  it("splits inline marks", () => {
    expect(inlines("see [the map](#/lessons) and **this**")).toEqual([
      { kind: "text", text: "see " },
      { kind: "link", text: "the map", href: "#/lessons" },
      { kind: "text", text: " and " },
      { kind: "strong", text: "this" },
    ]);
  });

  it("has every page in English and Spanish, each with a title and a summary", () => {
    expect([...helpLanguages()].sort()).toEqual(["en", "es"]);
    expect([...helpIdsIn("es")].sort()).toEqual([...helpIdsIn("en")].sort());
    expect(HELP_IDS.length).toBe(helpIdsIn("en").length);
    for (const lang of ["en", "es"])
      for (const id of HELP_IDS) {
        const page = helpPage(id, lang);
        expect(page?.title, `${lang}/${id}`).toBeTruthy();
        expect(page?.summary, `${lang}/${id}`).toBeTruthy();
      }
  });
});
