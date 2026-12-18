import { describe, expect, it } from "vitest";
import { COLEGIO_PARTS, COLEGIO_PROJECTS, EXTRAS, loadProjectCode, loadSolutionCode, projectHex } from "@/content/colegio/projects";
import en from "@/locales/en/colegio.json";
import es from "@/locales/es/colegio.json";
import { catalog } from "@/platform/module-registry";

// Etapa 24.3: the ten projects are complete in both languages, and Colegio's code is Arduino only.
type Texts = Record<string, { title: string; goal: string; build: string[]; safety: string[]; guided: string[]; learned: string[]; challenge: string }>;

describe("the Colegio content", () => {
  it("every project has its texts in Spanish and English, one guided text per check", () => {
    for (const lang of [es, en]) {
      const projects = lang.projects as Texts;
      for (const p of COLEGIO_PROJECTS) {
        const text = projects[p.id];
        expect(text, p.id).toBeDefined();
        if (!text) continue;
        expect(text.guided.length, `${p.id} guided`).toBe(p.checks.length);
        expect(text.learned.length, `${p.id} learned`).toBeGreaterThanOrEqual(3);
        expect(text.learned.length, `${p.id} learned`).toBeLessThanOrEqual(5);
        expect(text.build.length, `${p.id} build`).toBeGreaterThan(0);
        expect(text.challenge.length, `${p.id} challenge`).toBeGreaterThan(20);
        // Short sentences: no build step or guided step longer than 160 characters.
        for (const s of [...text.build, ...text.guided]) expect(s.length, s).toBeLessThanOrEqual(160);
      }
    }
  });

  it("uses only Colegio parts and named extras, and the parts are marked for Colegio in the catalogue", () => {
    for (const p of COLEGIO_PROJECTS) {
      for (const part of p.parts) expect(catalog.module(part.module)?.nivel, part.module).toBe("ambos");
      for (const m of p.materials) expect(catalog.module(m.item) !== undefined || (EXTRAS as readonly string[]).includes(m.item), m.item).toBe(true);
    }
    for (const id of COLEGIO_PARTS) {
      expect(catalog.module(id)?.nivel, id).toBe("ambos");
      expect((es.parts as Record<string, unknown>)[id], id).toBeDefined();
      expect((en.parts as Record<string, unknown>)[id], id).toBeDefined();
    }
  });

  it("each project has its code, its challenge's solution and a compiled .hex; the code is plain Arduino", async () => {
    for (const p of COLEGIO_PROJECTS) {
      const code = await loadProjectCode(p.id);
      const solution = await loadSolutionCode(p.id);
      expect(code, p.id).toBeTruthy();
      expect(solution, p.id).toBeTruthy();
      expect(projectHex(p.id), p.id).toBeTruthy();
      for (const src of [code ?? "", solution ?? ""]) {
        expect(src, p.id).not.toMatch(/#if|TCCR|OCR1|DDR[BCD]|PORT[BCD]\b|_BV\(/);
        expect(src, p.id).not.toMatch(/115200/);
      }
    }
  });
});
