import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { i18n } from "@/i18n/i18n";
import { isoNow, ModelWizard } from "./ModelWizard";
import { SAVED_MODELS_KEY, savedModels } from "./saved-models";

// Etapa 17.6: the wizard on a sensor's page: a capture in, a model out, kept in this browser.

beforeAll(async () => {
  await i18n.loadNamespaces("sensors");
});
afterEach(() => savedModels.set({}));

const rows = Array.from({ length: 600 }, (_, i) => `${(i / 10).toFixed(1)},${(22 + 0.02 * Math.sin(i * 1.7) + 0.01 * Math.cos(i * 5.3)).toFixed(4)}`);
const capture = new File([["t_s,temp_c", ...rows].join("\n")], "data.csv", { type: "text/csv" });

describe("ModelWizard (Etapa 17.6)", () => {
  it("dates carry their offset", () => {
    expect(isoNow(new Date("2026-12-14T13:30:00Z"))).toMatch(/^2026-12-14T\d\d:30:00[+-]\d\d:\d\d$/);
  });

  it("fits a capture, shows the metrics and the chart, and keeps the model in this browser", async () => {
    const user = userEvent.setup();
    render(<ModelWizard sensor="bme688" />);
    await user.upload(screen.getByLabelText("data.csv file"), capture);
    expect(await screen.findByText("data.csv: 2 columns, 600 rows.")).toBeTruthy();
    await user.type(screen.getByLabelText("Board (id)"), "im-v2");
    await user.type(screen.getByLabelText("Authors (names only, separated by commas)"), "Ada Lovelace");
    await user.type(screen.getByLabelText("Conditions (where, how, temperature…)"), "on the desk");
    expect((screen.getByLabelText("Column of temp (°C)") as HTMLSelectElement).value).toBe("temp_c");
    await user.click(screen.getByRole("button", { name: "Fit and validate" }));
    // Etapa 21.1: a BME688 at rest, whose module.json gives temp a datasheet tolerance: D2.1.
    expect(screen.getByText(/^Verdict: (good|acceptable|poor) \(criterion D2\.1: at rest, the mean error may also reach the datasheet.s tolerance\)$/)).toBeTruthy();
    expect(screen.getByText("Fitted on 420 samples, checked on 180 it did not use.")).toBeTruthy();
    expect(screen.getByRole("table", { name: /held-out samples/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: "temp: measured and model" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Keep in this browser" }));
    expect(screen.getByText(/^Kept\./)).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem(SAVED_MODELS_KEY) ?? "{}") as Record<string, { files: Record<string, string> }>;
    expect(Object.keys(stored)).toEqual(["bme688-reposo-chip-a"]);
    expect(Object.keys(stored["bme688-reposo-chip-a"]?.files ?? {})).toContain("bme688/modelos/bme688-reposo-chip-a/model.json");
  });

  it("refuses an e-mail among the authors, and says why", async () => {
    const user = userEvent.setup();
    render(<ModelWizard sensor="bme688" />);
    await user.upload(screen.getByLabelText("data.csv file"), capture);
    await screen.findByText(/2 columns/);
    await user.type(screen.getByLabelText("Board (id)"), "im-v2");
    await user.type(screen.getByLabelText("Authors (names only, separated by commas)"), "ana@example.org");
    await user.type(screen.getByLabelText("Conditions (where, how, temperature…)"), "on the desk");
    await user.click(screen.getByRole("button", { name: "Fit and validate" }));
    expect(screen.getByRole("alert").textContent).toContain("authors.0 looks like an e-mail address: remove it.");
    expect(screen.queryByRole("button", { name: "Keep in this browser" })).toBeNull();
  });
});
