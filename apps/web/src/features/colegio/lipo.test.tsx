import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { labAssembly } from "@/content/lab-assemblies";
import { lipoCode, loadLipoCode, LIPO_CELLS, lipoHex } from "@/content/colegio/projects";
import { benchChecks } from "@/domain/bench/connect";
import { autoBench } from "@/domain/bench/layout";
import en from "@/locales/en/colegio.json";
import es from "@/locales/es/colegio.json";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { setCourseLipo } from "@/platform/course-options";
import { MODULES } from "@/platform/module-registry";
import { KIT, missing, motorLimit, packMiswired, withPack } from "./lipo";
import { ProjectPage } from "./ProjectPage";

// Línea T, T2c.3: the six conditions of the LiPo kit in Colegio (the tutor's is in
// apps/api/tests/test_colegio_tutor.py).

function show(id: string) {
  const router = createMemoryRouter([{ path: "/colegio/proyectos/:projectId", Component: ProjectPage }], { initialEntries: [`/colegio/proyectos/${id}`] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Suspense fallback={null}>
        <RouterProvider router={router} />
      </Suspense>
    </QueryClientProvider>,
  );
}
const tryIt = () => screen.getByRole<HTMLButtonElement>("button", { name: en.bench.run });

describe("the LiPo kit in Colegio (T2c.3)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
  });
  afterEach(() => setCourseLipo(null));

  it("is not there unless the course or the teacher allows it, and only in its project", async () => {
    show("COL-13");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText(en.lipo.title)).toBeNull();
    expect(screen.getByText(en.power.usb)).toBeTruthy();
    document.body.innerHTML = "";
    setCourseLipo(true);
    show("COL-14");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText(en.lipo.title)).toBeNull();
  });

  it("does not run until the four parts of the kit and an adult are there, and says what is missing", async () => {
    setCourseLipo(true);
    show("COL-13");
    await userEvent.click(await screen.findByRole("switch", { name: en.lipo.use }));
    expect(tryIt().disabled).toBe(true);
    for (const k of KIT) {
      expect(tryIt().disabled).toBe(true);
      expect(screen.getByText(/is waiting/).textContent).toContain(en.lipo.kit[k]);
      await userEvent.click(screen.getByRole("checkbox", { name: en.lipo.kit[k] }));
    }
    expect(screen.queryByText(/is waiting/)).toBeNull();
    expect(tryIt().disabled).toBe(false);
    expect(screen.getByText(/up to 47% at most/)).toBeTruthy();
    // another pack is another kit to check
    await userEvent.selectOptions(screen.getByLabelText(en.lipo.pack), "1");
    expect(tryIt().disabled).toBe(true);
    expect(screen.getByText(/the PWM needs no limit/)).toBeTruthy();
  });

  it("limits a 6 V motor: 47 % on 3S, 71 % on 2S, none on 1S; never more than 12.6 V", () => {
    expect(LIPO_CELLS.map((c) => [motorLimit(c).full, Math.floor(motorLimit(c).duty * 100)])).toEqual([[12.6, 47], [8.4, 71], [4.2, 100]]);
    expect(missing(new Set(KIT))).toEqual([]);
  });

  it("has a program for each pack, that names it", async () => {
    const source = await loadLipoCode();
    for (const c of LIPO_CELLS) {
      expect(lipoCode(source, c)).toContain(`const int CELDAS = ${c};`);
      expect(lipoHex(c)).toBeTruthy();
    }
    expect(source).toContain("MAXIMO");
  });

  it("stops when the pack's positive reaches the board, and the right bench has no warning", () => {
    const state = withPack(labAssembly("COL-13")!, 3);
    const ctx = benchContext(state, { breadboard: "protoboard-830" })!;
    const bench = autoBench(state, ctx, signalsOf, (m) => MODULES.get(m)?.supply?.min);
    expect(benchChecks(state, bench, ctx, signalsOf)).toEqual([]);
    const item = bench.items.find((i) => i.part === "holder")!.id;
    for (const node of ["5V", "VIN", "PD7", "GND"]) {
      const board = ctx.boardPins.find((p) => p.node === node)!.id;
      const wrong = { ...bench, wires: [...bench.wires, { ...bench.wires[0]!, id: "x", a: { item, pin: "PLUS" }, b: { board } }] };
      expect(packMiswired(benchChecks(state, wrong, ctx, signalsOf)), node).toBe(true);
    }
  });

  it("leaves the charging to the adult and says it in both languages", () => {
    expect(es.lipo.charge).toMatch(/solo el adulto/);
    expect(en.lipo.charge).toMatch(/Only the adult/);
    for (const d of [es, en]) expect(Object.keys(d.lipo.kit)).toEqual([...KIT]);
  });
});
