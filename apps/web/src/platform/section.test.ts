import { describe, expect, it, vi } from "vitest";
import { loadLocalConfig } from "./services";
import { chooseSection, chosenSection, fixedSection, parseSeccion, sectionOfPath, sectionRedirect, showsPortada } from "./section";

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

  it("the start page shows the front page the first time, then opens the chosen section (28.1.3)", () => {
    expect(sectionRedirect("/", null, null)).toBeNull();
    expect(showsPortada("/", null, null)).toBe(true);
    expect(showsPortada("/", null, "universidad")).toBe(false);
    expect(sectionRedirect("/", null, "universidad")).toBeNull();
    expect(sectionRedirect("/", null, "colegio")).toBe("/colegio");
    // The logo's link: the front page always, whatever was chosen.
    expect(showsPortada("/inicio", null, "colegio")).toBe(true);
    expect(sectionRedirect("/inicio", null, "colegio")).toBeNull();
    // 24.1's welcome page leads to it.
    expect(sectionRedirect("/bienvenida", null, null)).toBe("/inicio");
    // Any other address keeps working without a choice: a shared link is never interrupted.
    expect(sectionRedirect("/lessons/UNO-01", null, null)).toBeNull();
    expect(sectionRedirect("/colegio", null, null)).toBeNull();
    expect(showsPortada("/colegio", null, null)).toBe(false);
  });

  it("a fixed section hides the other one and the front page: they lead to this one's start", () => {
    expect(sectionRedirect("/", "colegio", null)).toBe("/colegio");
    expect(sectionRedirect("/datasheet", "colegio", "universidad")).toBe("/colegio");
    expect(sectionRedirect("/colegio/proyectos", "colegio", null)).toBeNull();
    expect(sectionRedirect("/colegio", "universidad", "colegio")).toBe("/");
    expect(sectionRedirect("/", "universidad", "colegio")).toBeNull();
    expect(sectionRedirect("/bienvenida", "colegio", null)).toBe("/colegio");
    expect(sectionRedirect("/inicio", "colegio", null)).toBe("/colegio");
    expect(sectionRedirect("/inicio", "universidad", null)).toBe("/");
    expect(showsPortada("/", "universidad", null)).toBe(false);
    expect(showsPortada("/inicio", "colegio", null)).toBe(false);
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
