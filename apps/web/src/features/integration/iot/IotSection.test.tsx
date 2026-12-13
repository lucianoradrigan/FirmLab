import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";
import type { IotState } from "@/domain/iot";
import { withSensorNetwork } from "@/domain/iot-presets";
import { i18n, initI18n } from "@/i18n/i18n";
import { getBoard } from "@/platform/board-registry";
import { IotSection } from "./IotSection";

const boards = ["esp32-s3-devkitc1", "raspberry-pi-5"].flatMap((id) => getBoard(id) ?? []);
const preset = withSensorNetwork({ boards: [], links: [], increments: [] }).iot;

function Harness({ start }: { readonly start: IotState | undefined }) {
  const [iot, setIot] = useState(start);
  return (
    <MemoryRouter>
      <IotSection iot={iot} boards={boards} onChange={setIot} />
    </MemoryRouter>
  );
}

describe("the IoT network of a project (Etapa 16.6)", () => {
  beforeAll(async () => {
    await initI18n();
    await i18n.loadNamespaces(["integration", "sensors"]);
  });

  it("starts a network on a project without one", () => {
    render(<Harness start={undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Add an IoT network" }));
    expect(screen.getByRole("heading", { name: "Nodes" })).toBeTruthy();
  });

  it("links each link's protocol and format to its card", () => {
    render(<Harness start={preset} />);
    expect(screen.getAllByRole("link", { name: "About MQTT" })[0]?.getAttribute("href")).toBe("/lessons/protocols/mqtt");
    expect(screen.getAllByRole("link", { name: "About protobuf" })[0]?.getAttribute("href")).toBe("/lessons/protocols/protobuf");
  });

  it("checks the sensor network, flags a broken filter, and simulates it with losses", async () => {
    render(<Harness start={preset} />);
    expect(screen.getByText("The network checks out.")).toBeTruthy();

    const filter = screen.getAllByRole("textbox", { name: "Subscriber's filter" })[0];
    if (!filter) throw new Error("no filter field");
    fireEvent.change(filter, { target: { value: "firmlab/+/config" } });
    expect(screen.getByText(/Link 1: the subscriber's filter does not match the topic/)).toBeTruthy();
    fireEvent.change(screen.getAllByRole("textbox", { name: "Subscriber's filter" })[0] ?? filter, { target: { value: "firmlab/#" } });
    expect(screen.getByText("The network checks out.")).toBeTruthy();

    // The ESP32s are behaviour models, and the page says so.
    expect(screen.getAllByText(/behaviour model of an ESP32/)).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Link down" })[1] ?? document.body);
    // ×20: ten simulated seconds in half a real one.
    fireEvent.change(screen.getByRole("combobox", { name: "Speed" }), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: /Start/ }));
    const seconds = () => Number(/([\d.]+) s/.exec(screen.getByRole("timer").textContent ?? "")?.[1] ?? 0);
    await waitFor(() => expect(seconds()).toBeGreaterThanOrEqual(10), { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: /Pause/ }));
    const log = screen.getByRole("heading", { name: "Message log" }).nextElementSibling;
    if (!(log instanceof HTMLElement)) throw new Error("no log");
    expect(within(log).getAllByText(/gateway receives #\d+ from nodo-1/).length).toBeGreaterThan(2);
    expect(within(log).getAllByText(/#\d+ held until the link is back/).length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: /nodo-1: \d+ readings/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Send config to nodo-1" }));
    fireEvent.click(screen.getByRole("button", { name: /Start/ }));
    expect(await screen.findByRole("button", { name: /Send config to nodo-1 · ack v2/ }, { timeout: 5000 })).toBeTruthy();
  });
});
