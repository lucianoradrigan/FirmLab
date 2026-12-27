import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TUTORIAL_META } from "@/content/pcb-tutorials";
import { initI18n } from "@/i18n/i18n";
import { layersFor } from "./BoardViewer";
import { MyBoard } from "./MyBoard";
import { VISUAL_IDS, viewUrl, visualTutorialQuery, type VisualTutorial } from "./visual-tutorials";
import { VisualStep } from "./VisualStep";

const load = async (id: string): Promise<VisualTutorial> => {
  const found = await new QueryClient().query(visualTutorialQuery(id));
  if (!found) throw new Error(id);
  return found;
};
const inApp = (node: React.ReactNode) =>
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>
    </MemoryRouter>,
  );

describe("visual tutorials", () => {
  beforeAll(async () => {
    await initI18n();
  });
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 404 }))));
  afterEach(() => vi.unstubAllGlobals());

  it("are the ones the library names, each on its own handbook unit", async () => {
    const named = Object.entries(TUTORIAL_META).flatMap(([unit, m]) => (m.visual ? [[m.visual, unit]] : []));
    expect(named.map(([id]) => id).sort()).toEqual([...VISUAL_IDS]);
    for (const [id, unit] of named) expect((await load(id ?? "")).steps.tutorial).toBe(unit);
  });

  it("have an address for every picture and project", async () => {
    for (const id of VISUAL_IDS) {
      const { views } = await load(id);
      for (const s of Object.values(views.states)) expect(viewUrl(id, s.zip)).toBeTruthy();
      for (const s of Object.values(views.steps)) expect(viewUrl(id, s.picture.after.wide.src)).toBeTruthy();
    }
  });

  it("give a step its instruction, both menus, the picture, the expected result, the project and the whole text", async () => {
    const tutorial = await load("drc-walkthrough");
    const step = tutorial.steps.steps["s0-6"];
    if (!step) throw new Error("no step");
    inApp(<VisualStep tutorial={tutorial} step={step} stepId="s0-6" why={<p>the handbook</p>} />);
    expect(await screen.findByText(step.do.en)).toBeTruthy();
    expect(screen.getByText("Design Rules Checker")).toBeTruthy();
    expect(screen.getByText("Comprobar reglas de diseño")).toBeTruthy();
    expect(screen.getAllByAltText(step.picture.alt.en).length).toBeGreaterThan(0);
    expect(screen.getByText(step.see.en)).toBeTruthy();
    expect(screen.getByText(step.mistake.en)).toBeTruthy();
    expect(screen.getByText("the handbook")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open this step in KiCad/ }).getAttribute("download")).toBe("drc-walkthrough-p5-thin-segment.zip");
    expect(screen.getByText(/ERC 0, DRC 1/)).toBeTruthy();
  });

  it("switch between before and after with the keyboard", async () => {
    const tutorial = await load("drc-walkthrough");
    const step = tutorial.steps.steps["s0-0"];
    if (!step) throw new Error("no step");
    inApp(<VisualStep tutorial={tutorial} step={step} stepId="s0-0" why={null} />);
    const before = await screen.findByRole("button", { name: "Before" });
    expect(before.getAttribute("aria-pressed")).toBe("false");
    before.focus();
    await userEvent.keyboard("{Enter}");
    expect(before.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByAltText(/^Before the step\./).length).toBeGreaterThan(0);
    // The notes tell how the step is left, not what the picture of before shows.
    expect(screen.getByText("When you finish this step:")).toBeTruthy();
  });

  it("check my board by list when the API does not answer", async () => {
    const tutorial = await load("drc-walkthrough");
    inApp(<MyBoard tutorial={tutorial} />);
    const section = await screen.findByRole("region", { name: "Check my board" });
    expect(await within(section).findByText(/does not answer now/)).toBeTruthy();
    expect(within(section).getAllByRole("checkbox")).toHaveLength(8);
    expect(within(section).getByRole("link", { name: /Separate two tracks/ }).getAttribute("href")).toBe("/pcb/exercises?ex=clearance");
  });

  it("show one side's copper without touching the other layers", () => {
    const all = ["F.Cu", "B.Cu", "Edge.Cuts"];
    expect(layersFor(all, "both")).toEqual(all);
    expect(layersFor(all, "F.Cu")).toEqual(["F.Cu", "Edge.Cuts"]);
    expect(layersFor(all, "B.Cu")).toEqual(["B.Cu", "Edge.Cuts"]);
  });
});
