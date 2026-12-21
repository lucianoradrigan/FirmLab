import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18next from "i18next";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getModule, isUserPart, moduleList } from "@/platform/module-registry";
import { refreshUserParts } from "@/platform/user-parts";
import { partOf, emptyForm } from "./draft";
import { PartWizard } from "./PartWizard";

// The Add-a-part wizard with the API faked at fetch: written, checked, previewed, saved; and a saved
// part joining the catalogue the projects use.

const posted: unknown[] = [];
let stored: unknown[] = [];

function fakeApi(canEdit: boolean) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        const part = JSON.parse(String(init.body)) as { id: string };
        posted.push(part);
        stored = [...stored, part];
        return new Response(JSON.stringify(part), { status: 201 });
      }
      if (String(input).endsWith("/user-parts")) return new Response(JSON.stringify({ parts: stored, canEdit }), { status: 200 });
      return new Response("", { status: 404 });
    }),
  );
}

function renderWizard() {
  const router = createMemoryRouter(
    [
      { path: "/parts/new", element: <PartWizard /> },
      { path: "/parts/:id", element: <p>part page</p> },
    ],
    { initialEntries: ["/parts/new"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("the Add-a-part wizard", () => {
  beforeAll(async () => {
    await i18next.loadNamespaces(["part-kit", "parts"]);
  });
  beforeEach(() => {
    posted.length = 0;
    stored = [];
  });
  afterEach(() => vi.unstubAllGlobals());

  it("checks an I²C sensor as it is written, previews its wiring and saves it", async () => {
    fakeApi(true);
    await refreshUserParts();
    const router = renderWizard();
    const user = userEvent.setup();
    // the starting form is an I²C sensor with SDA and SCL, but no name, addresses or datasheet yet
    expect(await screen.findByRole("heading", { name: /to fix$/ })).toBeTruthy();
    expect(screen.getByText("The preview appears when the part has no problems left.")).toBeTruthy();
    await user.type(screen.getByLabelText("Name"), "SHT31 humidity");
    expect((screen.getByLabelText("Id") as HTMLInputElement).value).toBe("sht31-humidity");
    await user.type(screen.getByLabelText("Description"), "Relative humidity and temperature over I²C.");
    await user.type(screen.getByLabelText("I²C addresses"), "0x44, 0x45");
    await user.type(screen.getByLabelText("Document title"), "SHT3x-DIS datasheet");
    await user.type(screen.getByLabelText("Link to the datasheet"), "https://example.org/sht3x.pdf");
    await user.type(screen.getByLabelText("A fact you took from it"), "I²C address 0x44 or 0x45");
    await user.type(screen.getByLabelText("Where it is"), "Table 7");
    expect(await screen.findByRole("heading", { name: "Ready: no problems" })).toBeTruthy();
    // FirmLab's pins on the ESP32-S3: the board's I²C bus
    const table = screen.getByRole("table", { name: /SHT31 humidity on the/ });
    // a pin for each bus line, as on a catalogue part's page
    expect(table.textContent).toMatch(/SDA\w+I²C SDA/);
    expect(table.textContent).toMatch(/SCL\w+I²C SCL/);
    expect(screen.getByRole("img", { name: /The schematic of SHT31 humidity/ })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save on the course server" }));
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ id: "sht31-humidity", bus: "i2c", i2c: { addresses: [0x44, 0x45], default: 0x44 }, simulation: { model: "none", engines: [] } });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/parts/sht31-humidity"));
    // it is in the catalogue the projects use, marked as added
    expect(getModule("sht31-humidity")?.name).toBe("SHT31 humidity");
    expect(isUserPart("sht31-humidity")).toBe(true);
    expect(moduleList().some((m) => m.id === "sht31-humidity")).toBe(true);
  });

  it("refuses an id of the catalogue and only downloads when the server is read-only", async () => {
    fakeApi(false);
    await refreshUserParts();
    renderWizard();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Id"), "bme688");
    // next to the field and in the list of problems
    expect(screen.getAllByText("Id: already used by another part. Choose another.", { exact: false }).length).toBeGreaterThan(0);
    expect((screen.getByRole("button", { name: "Save on the course server" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/only lets some people add parts/)).toBeTruthy();
  });

  it("makes a GPIO actuator from the form, with no I²C and no datasheet when generic", () => {
    const form = { ...emptyForm(), name: "Vibration motor", id: "vibration-motor", kind: "actuator" as const, bus: "gpio" as const, signals: [{ name: "IN", needs: "gpio-out" as const, note: "" }], generic: true, description: "A small motor." };
    const part = partOf(form);
    expect(part.i2c).toBeUndefined();
    expect(part.datasheet).toBeNull();
    expect(part.supply).toEqual({ min: 3.3, max: 5 });
  });
});
