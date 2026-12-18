import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { EXAMPLES } from "@/domain/codegen/examples";
import { settingsStore } from "@/features/settings/settings-store";
import { GeneratedCode } from "./GeneratedCode";

afterEach(() => act(() => settingsStore.reset()));

// The panel loads its translations lazily: wait for it, then open it as a click on the summary would.
async function openPanel(container: HTMLElement) {
  const details = await waitFor(() => {
    const d = container.querySelector("details");
    if (!d) throw new Error("not yet");
    return d;
  });
  act(() => {
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
  });
}

const nucleo = EXAMPLES["nucleo"]?.state ?? { boards: [], links: [], increments: [], parts: [] };

describe("GeneratedCode: the framework of a board (Etapa 22)", () => {
  it("writes the HAL by default and STM32duino when picked, and remembers it", async () => {
    const { container } = render(<GeneratedCode name="Tablero" state={nucleo} board="nucleo-g474re" code="" onUse={() => {}} />);
    await openPanel(container);
    const pick = await screen.findByRole("combobox", { name: "Framework" });
    const files = () => [...(screen.getByRole("combobox", { name: "File" }) as HTMLSelectElement).options].map((o) => o.value);
    await waitFor(() => expect(files()).toContain("src/lab/project.c"));
    await userEvent.selectOptions(pick, "stm32-arduino");
    await waitFor(() => expect(files()).toContain("platformio.ini"));
    expect(files().some((f) => f.endsWith(".ino"))).toBe(true);
    expect(settingsStore.get().projectFrameworks).toEqual({ "nucleo-g474re": "stm32-arduino" });
  });

  it("has no framework choice for a board with one (the Uno)", async () => {
    const uno = EXAMPLES["uno"]?.state ?? { boards: [], links: [], increments: [], parts: [] };
    const { container } = render(<GeneratedCode name="Uno" state={uno} board="arduino-uno-r3" code="" onUse={() => {}} />);
    await openPanel(container);
    await screen.findByRole("combobox", { name: "File" });
    expect(screen.queryByRole("combobox", { name: "Framework" })).toBeNull();
  });
});
