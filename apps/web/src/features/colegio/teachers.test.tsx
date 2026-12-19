import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { Suspense } from "react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COLEGIO_PROJECTS } from "@/content/colegio/projects";
import en from "@/locales/en/docentes.json";
import es from "@/locales/es/docentes.json";
import { PlanPage, TeachersPage } from "./TeachersPage";

type Plans = Record<string, { objectives: string[]; questions: string[]; rubric: { levels: string[] }[]; mistakes: unknown[]; s45: string; s90: string }>;

function show(path: string) {
  const router = createMemoryRouter(
    [
      { path: "/colegio/docentes", Component: TeachersPage },
      { path: "/colegio/docentes/:projectId", Component: PlanPage },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Suspense fallback={null}>
        <RouterProvider router={router} />
      </Suspense>
    </QueryClientProvider>,
  );
}

describe("For teachers (Etapa 24.4)", () => {
  beforeEach(() => {
    localStorage.removeItem("firmlab-colegio-docente");
    // No course server (Lite): /api/colegio does not answer.
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
  });

  it("has a plan for every project in both languages, with a rubric of 3 or 4 criteria", () => {
    for (const lang of [es, en]) {
      const plans = lang.projects as Plans;
      for (const p of COLEGIO_PROJECTS) {
        const plan = plans[p.id];
        expect(plan, p.id).toBeDefined();
        expect(plan?.objectives.length).toBeGreaterThanOrEqual(2);
        expect(plan?.questions.length).toBeGreaterThanOrEqual(3);
        expect(plan?.rubric.length).toBeGreaterThanOrEqual(3);
        expect(plan?.rubric.length).toBeLessThanOrEqual(4);
        for (const r of plan?.rubric ?? []) expect(r.levels).toHaveLength(lang.plan.levels.length);
        expect(plan?.mistakes.length).toBeGreaterThanOrEqual(3);
        expect(plan?.s45 && plan.s90).toBeTruthy();
      }
    }
  });

  it("hides the solution until teacher mode is on, with its warning (Lite: a switch)", async () => {
    show("/colegio/docentes/COL-01");
    expect(await screen.findByText(/The solution is hidden/)).toBeTruthy();
    expect(screen.queryByText(/void letraS/)).toBeNull();
    // The switch lives on the teachers' page.
    show("/colegio/docentes");
    const toggle = await screen.findByRole("switch", { name: "Show the solutions (teacher mode)" });
    expect(screen.getByText(/stay visible on this computer/)).toBeTruthy();
    await userEvent.click(toggle);
    expect(JSON.parse(localStorage.getItem("firmlab-colegio-docente") ?? "false")).toBe(true);
    expect(await screen.findByText(/void letraS/, undefined, { timeout: 5000 })).toBeTruthy();
  });

  it("links the three School videos, which play on the front page with their captions (28.1.9)", async () => {
    show("/colegio/docentes");
    const first = await screen.findByRole("link", { name: "School: your first circuit, from the 3D bench to the blinking LED" });
    expect(first.getAttribute("href")).toBe("/inicio?video=v2-colegio-primer-circuito");
    expect(screen.getByRole("link", { name: "School: a distance sensor that moves a servo" }).getAttribute("href")).toBe("/inicio?video=v3-colegio-sensor-servo");
    expect(screen.getByRole("link", { name: "School, for teachers: planning, solutions and teacher mode" }).getAttribute("href")).toBe("/inicio?video=v4-colegio-docentes");
  });

  it("leaves the curriculum to the course team: no invented codes", () => {
    for (const lang of [es, en]) expect(JSON.stringify(lang.curriculum)).not.toMatch(/OA\s?\d|\b[A-Z]{2,}\d{2,}\b/);
  });
});
