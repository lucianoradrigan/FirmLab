import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { queryClient } from "@/app/query-client";
import { i18n, initI18n } from "@/i18n/i18n";
import { TheorySidebar } from "./reader/TheorySidebar";
import { theoryOriginal } from "./theory-language";
import { UnitPage } from "./UnitPage";

// P8.8: the PCB handbook in Spanish, over the English original.

const LEVELS = "three-learning-levels";
const show = (page: React.ReactNode) =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Suspense fallback={null}>{page}</Suspense>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("a handbook with a Spanish translation", () => {
  beforeAll(async () => {
    await initI18n();
  });
  afterEach(() => {
    theoryOriginal.set(false);
  });

  it("is read in Spanish, marked as not reviewed, with the English one click away", async () => {
    await i18n.changeLanguage("es");
    show(<UnitPage course="pcb-v12" unitId={LEVELS} at={null} />);
    const article = await screen.findByRole("article", { name: /Tres niveles de aprendizaje/ });
    expect(article.getAttribute("lang")).toBe("es");
    expect(screen.getByRole("note").textContent).toContain("Traducción sin revisar");
    expect(screen.getByText("Hay que dominarlo")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ver el original en inglés" }));
    expect((await screen.findByRole("article", { name: /Three learning levels/ })).getAttribute("lang")).toBe("en");
    expect(screen.getByText("Must be mastered")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver en español" }));
    expect(await screen.findByText("Hay que dominarlo")).toBeTruthy();
  });

  it("stays in English in the English guide", async () => {
    await i18n.changeLanguage("en");
    show(<UnitPage course="pcb-v12" unitId={LEVELS} at={null} />);
    expect(await screen.findByRole("article", { name: /Three learning levels/ })).toBeTruthy();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("is searched by its Spanish or its English titles", async () => {
    await i18n.changeLanguage("es");
    show(<TheorySidebar course="pcb-v12" current={null} view="web" />);
    const box = await screen.findByRole("searchbox");
    for (const words of ["niveles de aprendizaje", "learning levels"]) {
      fireEvent.change(box, { target: { value: words } });
      expect(screen.getByRole("link", { name: /Tres niveles de aprendizaje/ })).toBeTruthy();
    }
  });

  it("without a translation, a handbook is shown as it is", async () => {
    await i18n.changeLanguage("es");
    show(<TheorySidebar course="firmware-v9" current={null} view="web" />);
    const list = (await screen.findAllByRole("list")).find((l) => l.getAttribute("lang"));
    expect(list?.getAttribute("lang")).toBe("en");
  });
});
