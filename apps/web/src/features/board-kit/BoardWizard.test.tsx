import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { strToU8 } from "three/addons/libs/fflate.module.js";
import { createMemoryRouter, RouterProvider } from "react-router";
import i18next from "i18next";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshUserBoards } from "@/platform/user-boards";
import templateBoard from "../../../../../packs/boards/_template/board.json";
import templatePins from "../../../../../packs/boards/_template/pins.csv?raw";
import templateTop from "../../../../../packs/boards/_template/images/top.svg?raw";
import { BoardWizard } from "./BoardWizard";
import { zipFiles } from "./draft";

// The wizard against the template kit (packs/boards/_template), with the API faked at fetch.

const kitZip = (pins = templatePins) =>
  new File(
    [zipFiles({ "board.json": strToU8(JSON.stringify(templateBoard)), "pins.csv": strToU8(pins), "images/top.svg": strToU8(templateTop) }).slice()],
    "kit.zip",
    { type: "application/zip" },
  );

const posted: FormData[] = [];

function fakeApi(canEdit: boolean) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        posted.push(init.body as FormData);
        return new Response(JSON.stringify({ id: "example-sensor-node" }), { status: 201 });
      }
      if (String(input).endsWith("/boards")) return new Response(JSON.stringify({ boards: [], canEdit }), { status: 200 });
      return new Response("", { status: 404 });
    }),
  );
}

function renderWizard() {
  const router = createMemoryRouter(
    [
      { path: "/boards/new", element: <BoardWizard /> },
      { path: "/boards/:id", element: <p>board page</p> },
    ],
    { initialEntries: ["/boards/new"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const steps = () => within(screen.getByRole("navigation", { name: "Steps" }));

describe("the Add-a-board wizard", () => {
  beforeAll(async () => {
    await i18next.loadNamespaces("kit");
  });
  beforeEach(() => {
    posted.length = 0;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("loads the template kit, reaches Emulated and saves it to the API", async () => {
    fakeApi(true);
    await refreshUserBoards();
    const user = userEvent.setup();
    const router = renderWizard();
    await user.upload(await screen.findByLabelText("Start from a kit ZIP (optional)"), kitZip());
    expect(await screen.findByDisplayValue("Example sensor node")).toBeTruthy();
    await user.click(steps().getByRole("button", { name: /Pins/ }));
    expect(screen.getByRole("table", { name: "18 pins" })).toBeTruthy();
    await user.click(steps().getByRole("button", { name: /Review/ }));
    expect(screen.getByRole("heading", { name: "Example sensor node is ready." })).toBeTruthy();
    expect(screen.getByText("Emulated")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save the board" }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/boards/example-sensor-node"));
    expect(posted).toHaveLength(1);
  });

  it("shows an invalid kit's problem at its step, and offers only the download without permission", async () => {
    fakeApi(false);
    await refreshUserBoards();
    const user = userEvent.setup();
    renderWizard();
    await user.upload(await screen.findByLabelText("Start from a kit ZIP (optional)"), kitZip(templatePins.replace("BTN,GPIO4,", "BTN,GPIO22,")));
    const pinsStep = await steps().findByRole("button", { name: /Pins.*1 problem/ });
    await user.click(pinsStep);
    expect(screen.getByText("Line 4: GPIO22 is not a pin of the ESP32-S3.")).toBeTruthy();
    await user.click(steps().getByRole("button", { name: /Review/ }));
    expect(screen.getByRole("heading", { name: "1 problem to fix" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save the board" })).toBeNull();
    expect(screen.getByRole("button", { name: "Download the kit (ZIP)" })).toBeTruthy();
  });

  it("says when a file is not a kit", async () => {
    fakeApi(true);
    const user = userEvent.setup();
    renderWizard();
    await user.upload(await screen.findByLabelText("Start from a kit ZIP (optional)"), new File(["hello"], "notes.zip"));
    expect(await screen.findByText("That file is not a ZIP.")).toBeTruthy();
  });
});
