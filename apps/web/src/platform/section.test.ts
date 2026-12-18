import { describe, expect, it, vi } from "vitest";
import { loadLocalConfig } from "./services";
import { chooseSection, chosenSection, fixedSection, parseSeccion, sectionOfPath, sectionRedirect } from "./section";

// Etapa 24.1: the two sections, by address; the welcome page, the kept choice and a fixed section.
const config = (body: unknown, status = 200): typeof fetch =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe("sections", () => {
  it("Colegio lives under /colegio; every other address is Universidad's, as it was", () => {
    expect(sectionOfPath("/colegio")).toBe("colegio");
    expect(sectionOfPath("/colegio/proyectos/COL-01")).toBe("colegio");
    expect(sectionOfPath("/colegios")).toBe("universidad");
    for (const path of ["/", "/lessons/UNO-01", "/datasheet/pins", "/theory", "/pcb", "/boards", "/parts/servo"])
      expect(sectionOfPath(path)).toBe("universidad");
  });

  it("the start page asks the first time, then opens the chosen section", () => {
    expect(sectionRedirect("/", null, null)).toBe("/bienvenida");
    expect(sectionRedirect("/", null, "universidad")).toBeNull();
    expect(sectionRedirect("/", null, "colegio")).toBe("/colegio");
    // Any other address keeps working without a choice: a shared link is never interrupted.
    expect(sectionRedirect("/lessons/UNO-01", null, null)).toBeNull();
    expect(sectionRedirect("/colegio", null, null)).toBeNull();
    expect(sectionRedirect("/bienvenida", null, null)).toBeNull();
  });

  it("a fixed section hides the other one: its pages lead to this one's start", () => {
    expect(sectionRedirect("/", "colegio", null)).toBe("/colegio");
    expect(sectionRedirect("/datasheet", "colegio", "universidad")).toBe("/colegio");
    expect(sectionRedirect("/colegio/proyectos", "colegio", null)).toBeNull();
    expect(sectionRedirect("/colegio", "universidad", "colegio")).toBe("/");
    expect(sectionRedirect("/", "universidad", "colegio")).toBeNull();
    expect(sectionRedirect("/bienvenida", "colegio", null)).toBe("/colegio");
    // Help and settings belong to both.
    expect(sectionRedirect("/help", "colegio", null)).toBeNull();
    expect(sectionRedirect("/settings", "colegio", null)).toBeNull();
  });

  it("does not ask a reader who was already using the platform: they were in Universidad", async () => {
    localStorage.removeItem("firmlab-section");
    localStorage.setItem("esp-lesson", '"UNO-01"');
    vi.resetModules();
    expect((await import("./section")).chosenSection()).toBe("universidad");
    localStorage.removeItem("esp-lesson");
    vi.resetModules();
    expect((await import("./section")).chosenSection()).toBeNull();
  });

  it("keeps the reader's choice", () => {
    chooseSection("colegio");
    expect(chosenSection()).toBe("colegio");
    expect(JSON.parse(localStorage.getItem("firmlab-section") ?? "null")).toBe("colegio");
    chooseSection("universidad");
    expect(chosenSection()).toBe("universidad");
  });

  it("reads the fixed section from local-config.json (a school's launcher or server)", async () => {
    await loadLocalConfig(config({ section: "Colegio" }));
    expect(fixedSection()).toBe("colegio");
    await loadLocalConfig(config({ section: "", server: "https://course.example.edu" }));
    expect(fixedSection()).toBeNull();
    await loadLocalConfig(config({ section: "escuela" }));
    expect(fixedSection()).toBeNull();
    await loadLocalConfig(config({}, 404));
    expect(fixedSection()).toBeNull();
    expect(parseSeccion(" universidad ")).toBe("universidad");
  });
});
