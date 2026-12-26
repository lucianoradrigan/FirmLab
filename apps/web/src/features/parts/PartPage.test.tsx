import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { MODULES } from "@/platform/module-registry";
import { exampleFrameworks, exampleHex } from "@/platform/part-examples";
import { PartCatalog } from "./PartCatalog";
import { PartPage } from "./PartPage";
import { tryBoards } from "./PartTryIt";

// The page's namespace loads on first use: wait for the tabs before looking.
async function show(id: string, tab = "about") {
  const module = MODULES.get(id);
  if (!module) throw new Error(id);
  const out = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/parts/${id}?tab=${tab}`]}>
        <PartPage module={module} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findAllByRole("tab");
  return out;
}

const NEW_PARTS = ["servo", "dc-motor", "relay", "buzzer-active", "buzzer-passive", "ws2812b-strip", "hc-sr04", "ldr", "keypad-4x4"];

describe("a part's page (Etapa 23.3)", () => {
  it("has five tabs and the part's safety notes, always in view", async () => {
    await show("servo");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["What it is", "Wiring", "Code", "Specifications", "Try it"]);
    const safety = screen.getByRole("complementary", { name: "Safety" });
    expect(within(safety).getAllByRole("listitem").length).toBe(3);
    // Three paragraphs of its own.
    expect(screen.getByRole("tabpanel").querySelectorAll("p").length).toBeGreaterThanOrEqual(3);
  });

  it("wires the HC-SR04 on each board and asks for a divider on a 3.3 V one", async () => {
    await show("hc-sr04", "connect");
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByRole("table").textContent).toContain("PB3");
    expect(within(panel).queryByText(/voltage divider/)).toBeNull();
    await userEvent.click(within(panel).getByRole("button", { name: "NUCLEO-G474RE" }));
    expect(within(panel).getByText(/voltage divider/)).toBeTruthy();
    expect(within(panel).getByRole("table").textContent).toContain("PA7");
    expect(within(panel).getByRole("img", { name: /Schematic of/ })).toBeTruthy();
  });

  it("the IM-V2 has the relay on board: the page says so instead of a table", async () => {
    await show("relay", "connect");
    await userEvent.click(screen.getByRole("button", { name: /IM-V2/ }));
    expect(screen.getByText(/already carries this part/)).toBeTruthy();
  });

  it("shows the datasheet's citations, or what is still to verify", async () => {
    const { unmount } = await show("dc-motor", "specs");
    expect(screen.getByRole("link", { name: /TB6612FNG/ })).toBeTruthy();
    unmount();
    await show("servo", "specs");
    expect(screen.getAllByText(/To verify:/).length).toBeGreaterThan(0);
  });

  it("every new part has its example in four frameworks (the strip in three) and runs on the Uno", () => {
    for (const id of NEW_PARTS) {
      const module = MODULES.get(id);
      if (!module) throw new Error(id);
      expect(exampleFrameworks(id), id).toEqual(
        id === "ws2812b-strip" ? ["arduino-avr", "esp32-arduino", "stm32-arduino"] : ["arduino-avr", "esp32-arduino", "stm32-arduino", "rpi-python"],
      );
      expect(exampleHex(id), id).toBeTruthy();
      expect(tryBoards(module)[0], id).toBe("arduino-uno-r3");
    }
  });

  it("«Try it» shows the run button and the part's control", async () => {
    await show("keypad-4x4", "try");
    expect(screen.getByRole("button", { name: "Run" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "4×4 keypad" })).toBeTruthy();
  });

  it("the catalogue links every part to its page", async () => {
    render(
      <MemoryRouter>
        <PartCatalog />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Parts" });
    for (const id of NEW_PARTS) expect(document.querySelector(`a[href="/parts/${id}"]`), id).not.toBeNull();
    expect(document.querySelectorAll("a[href^='/parts/']:not([href='/parts/new'], [href='/parts/chip'])").length).toBe(MODULES.size);
    for (const page of ["new", "chip"]) expect(document.querySelector(`a[href='/parts/${page}']`), page).not.toBeNull();
  });
});
