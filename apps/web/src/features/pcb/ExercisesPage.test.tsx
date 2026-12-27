import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import { TUTORIAL_META } from "@/content/pcb-tutorials";
import { EXERCISES } from "@/domain/pcb/exercises";
import { initI18n } from "@/i18n/i18n";
import { ExercisesPage } from "./ExercisesPage";
import { SCENES } from "./ExerciseScene";

const page = (path = "/pcb/exercises") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ExercisesPage />
    </MemoryRouter>,
  );

describe("the small PCB exercises, on the page", () => {
  beforeAll(async () => {
    await initI18n();
  });

  it("has a drawing and a tutorial for each one", () => {
    const visuals = Object.values(TUTORIAL_META).map((m) => m.visual);
    for (const e of EXERCISES) {
      expect(SCENES[e.id]).toBeDefined();
      expect(visuals).toContain(e.tutorial);
    }
  });

  it("is solved with the keyboard alone, answers at once and starts again", async () => {
    const user = userEvent.setup();
    page();
    const card = await screen.findByRole("region", { name: /Separate two tracks/ });
    expect(within(card).getByRole("status").textContent).toMatch(/Not yet\. SCL is too close to SDA/);
    within(card).getByRole("button", { name: /^SCL track, at/ }).focus();
    await user.keyboard("{Shift>}{ArrowDown}{ArrowDown}{/Shift}");
    expect(within(card).getByRole("status").textContent).toMatch(/^Done\./);
    await user.click(within(card).getByRole("button", { name: "Start again" }));
    expect(within(card).getByRole("status").textContent).toMatch(/^Not yet\./);
  });

  it("is solved with the buttons, and gives its hints one by one", async () => {
    const user = userEvent.setup();
    page();
    const card = await screen.findByRole("region", { name: /Do not cross the cut/ });
    await user.click(within(card).getByRole("button", { name: "Show hint 1 of 2" }));
    expect(within(card).getAllByRole("listitem")).toHaveLength(1);
    const down = within(card).getByRole("button", { name: "Corner of CLK: down" });
    for (let i = 0; i < 9; i++) await user.click(down);
    expect(within(card).getByRole("status").textContent).toMatch(/^Done\./);
  });

  it("says it is a simplified model, and a link goes to one exercise", async () => {
    page("/pcb/exercises?ex=antenna");
    expect(await screen.findByText("Simplified model; it does not replace the DRC.")).toBeTruthy();
    expect(document.activeElement?.getAttribute("data-exercise")).toBe("antenna");
  });
});
