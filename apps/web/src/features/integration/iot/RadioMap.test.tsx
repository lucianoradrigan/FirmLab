import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import type { IotState } from "@/domain/iot";
import { withSensorNetwork } from "@/domain/iot-presets";
import { i18n, initI18n } from "@/i18n/i18n";
import { getBoard } from "@/platform/board-registry";
import { IotSection } from "./IotSection";

const boards = ["esp32-s3-devkitc1", "raspberry-pi-5"].flatMap((id) => getBoard(id) ?? []);
let last: IotState | undefined;
function Harness() {
  const [iot, setIot] = useState(withSensorNetwork({ boards: [], links: [], increments: [] }).iot);
  return (
    <MemoryRouter>
      <IotSection
        iot={iot}
        boards={boards}
        onChange={(x) => {
          last = x;
          setIot(x);
        }}
      />
    </MemoryRouter>
  );
}

describe("the radio map (Línea T, T4.7 and T4.8)", () => {
  beforeAll(async () => {
    await initI18n();
    await i18n.loadNamespaces(["integration", "sensors"]);
  });

  it("a project opens by hand; a link by distance brings the map, moved by keys and by numbers", () => {
    render(<Harness />);
    expect(screen.queryByRole("heading", { name: "Radio map" })).toBeNull();
    expect(screen.getAllByRole("slider", { name: /Loss/ })).toHaveLength(2);
    fireEvent.change(screen.getAllByRole("combobox", { name: "Link's losses" })[0]!, { target: { value: "distance" } });
    expect(screen.getAllByRole("slider", { name: /Loss/ })).toHaveLength(1);

    const x = screen.getByRole("spinbutton", { name: "x of nodo-1 (m)" });
    fireEvent.change(x, { target: { value: "40" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "y of nodo-1 (m)" }), { target: { value: "0" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Shadowing σ (dB)" }), { target: { value: "0" } });
    const list = screen.getByRole("list", { name: "Quality of the links by distance" });
    // 21 − 40.1 − 30·log10(40): the same numbers as sim-core's table.
    expect(within(list).getByText(/nodo-1 → AP: 40 m · RSSI -67.2 dBm · margin 31.2 dB/)).toBeTruthy();
    expect(within(list).getByText(/good signal/)).toBeTruthy();

    const station = screen.getByRole("button", { name: /nodo-1, at x 40 m, y 0 m/ });
    fireEvent.keyDown(station, { key: "ArrowRight" });
    expect(last?.nodes.find((n) => n.id === "n1")?.x).toBe(41);
    fireEvent.change(x, { target: { value: "4000" } });
    expect(within(list).getByText(/out of reach/)).toBeTruthy();
    expect(screen.getByRole("img", { name: /RSSI against distance: at 4 km/ })).toBeTruthy();
  });

  it("the explorer gives LoRa's time on the air and its sources, and the scenarios leave the project alone", () => {
    render(<Harness />);
    last = undefined;
    const lab = screen.getByText("Radio explorer and scenarios").closest("details")!;
    lab.open = true;
    fireEvent(lab, new Event("toggle"));
    fireEvent.change(within(lab).getByRole("combobox", { name: "What to open" }), { target: { value: "lora" } });
    expect(within(lab).getByRole("status").textContent).toMatch(/On the air 1.48 s/);
    fireEvent.change(within(lab).getByRole("combobox", { name: "Spreading factor" }), { target: { value: "9" } });
    expect(within(lab).getByRole("status").textContent).toMatch(/On the air 205.8 ms/);
    // C3.10: the Semtech sheet was opened (rev. 4, sections 4.1.1.6 and 4.1.1.7), so no LoRa source is left to check.
    expect(within(lab).getByText(/SX1276\/77\/78\/79 Datasheet rev\. 4/)).toBeTruthy();
    expect(within(lab).queryByText(/to be checked/)).toBeNull();
    fireEvent.change(within(lab).getByRole("combobox", { name: "What to open" }), { target: { value: "hidden" } });
    expect(within(lab).getByRole("heading", { name: "Frames on the air" })).toBeTruthy();
    expect(within(lab).getByRole("button", { name: /oeste, at x -500 m/ })).toBeTruthy();
    expect(last).toBeUndefined();
  });
});
