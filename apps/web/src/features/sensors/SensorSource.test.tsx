import type { ModelReading } from "@firmlab/sim-core/sensors";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18n";
import { pinnedModel } from "./pinned-model";
import { SensorSource } from "./SensorSource";
import { TICK_MS } from "./use-model-player";

// Etapa 17.4: where a sensor's data come from: the slider, or a model with its card and chart.

beforeAll(async () => {
  await i18n.loadNamespaces("sensors");
});
afterEach(() => {
  pinnedModel.set(null);
  vi.useRealTimers();
});

function setup(sensor: "bme688" | "bmi270" = "bme688") {
  const readings: ModelReading[] = [];
  const manual = vi.fn();
  render(
    <SensorSource
      sensor={sensor}
      label={sensor.toUpperCase()}
      manual={<label>slider<input type="range" /></label>}
      base={{ temp: 22, hum: 45, press: 1013.25, gas: 50000, acc_z: 1 }}
      onReading={(r) => readings.push(r)}
      onManual={manual}
    />,
  );
  return { readings, manual };
}

describe("SensorSource (Etapa 17.4)", () => {
  it("starts on the manual slider, and offers the sensor's models", async () => {
    const { manual } = setup();
    expect(screen.getByRole("group", { name: "Data of the BME688" })).toBeTruthy();
    expect(screen.getByRole("slider")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: /Model/ }));
    const picker = screen.getByRole("combobox", { name: "Model" });
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "BME688 at rest, real capture (IM-V2, chip A)",
      "BME688 at rest (IM-V2, chip A)",
      "BME688 just powered up (synthetic)",
      "BME688 at rest (synthetic)",
      "BME688 blown on (synthetic)",
      "BME688 at different heights (synthetic)",
    ]);
    // Measured models come first; a synthetic one's card: provenance, verdict, tag and calibration.
    await userEvent.selectOptions(picker, "bme688-reproduccion-sintetico");
    expect(screen.getByText("synthetic")).toBeTruthy();
    expect(screen.getByText("Verdict: not validated")).toBeTruthy();
    expect(screen.getByText("cold start")).toBeTruthy();
    expect(screen.getByText("CC0-1.0")).toBeTruthy();
    expect(screen.getByText(/Uses the calibration of chip-sintetico/)).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: /Manual/ }));
    expect(manual).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("slider")).toBeTruthy();
  });

  it("plays a model: readings reach the engine and the live chart, with the raw registers of a replay", async () => {
    const { readings } = setup();
    await userEvent.click(screen.getByRole("radio", { name: /Model/ }));
    await waitFor(() => expect(readings.length).toBeGreaterThan(2), { timeout: 3000 });
    expect(readings[0]?.raw?.["adc_temp"]).toBeGreaterThan(0);
    expect(screen.getByRole("figure").textContent).toMatch(/Temperature 2\d\.\d+ °C/);
    await userEvent.click(screen.getByRole("button", { name: "Pause" }));
    const count = readings.length;
    await new Promise((r) => setTimeout(r, TICK_MS * 3));
    expect(readings.length).toBe(count);
  });

  it("a response model has its event button, added to the manual values", async () => {
    const { readings } = setup();
    await userEvent.click(screen.getByRole("radio", { name: /Model/ }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Model" }), "bme688-respuesta-sintetico");
    const blow = await screen.findByRole("button", { name: "Blow" });
    await waitFor(() => expect(readings.at(-1)?.values["hum"]).toBe(45));
    await userEvent.click(blow);
    await waitFor(() => expect(readings.at(-1)?.values["hum"] ?? 0).toBeGreaterThan(46), { timeout: 4000 });
    expect(screen.getByText(/Added to the manual values: Temperature 22 °C, Pressure 1013.25 hPa/)).toBeTruthy();
  });

  it("a guided step fixes the model: locked, with the step's note", async () => {
    act(() => pinnedModel.set({ model: "bmi270-reproduccion-sintetico", seed: 1 }));
    setup("bmi270");
    expect(screen.getByRole("note").textContent).toBe("This step uses BMI270 · shaken, so its check sees the same data every time.");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("BMI270 shaken (synthetic)")).toBeTruthy();
  });

  it("a table model is moved with its input", async () => {
    setup("bmi270");
    await userEvent.click(screen.getByRole("radio", { name: /Model/ }));
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Model" }), "bmi270-tabla-sintetico");
    expect(await screen.findByRole("slider", { name: "Angle: 0 deg" })).toBeTruthy();
  });
});
