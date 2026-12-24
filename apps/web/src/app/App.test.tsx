import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DataRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WARM_MS, warmApp } from "@/test/warm-app";

// End to end through the real router, loaders and query client (only the network is faked).
// The first render waits for lazily loaded chunks, which a cold transform can make slow.
// Generous: with the Pi engine tests (real Pyodide) in parallel, the first route can take > 5 s.
// Every 250 ms, not 50: each retry walks the whole page, which on a busy computer is time it takes from React.
const LOAD = { timeout: 15_000, interval: 250 };

// resetModules gives each test a fresh i18n instance: load its catalogues like main.tsx does.
// Each test's router is disposed after it, so it stops following (and rewriting) the shared URL.
let router: DataRouter | null = null;
async function loadApp() {
  await (await import("@/i18n/i18n")).initI18n();
  router = (await import("./router")).router;
  return (await import("./App")).App;
}
// Each test stays within a page or two: a journey of five shared one time limit, and a busy computer
// (CI, or an emulator beside it) ran out of it with nothing wrong (C2.1).
describe("App", () => {
  beforeAll(warmApp, WARM_MS);
  afterEach(() => {
    router?.dispose();
    router = null;
  });
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ overview: [], facts: [], entries: [] }))),
    );
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it("opens a lesson from its URL and remembers a ticked step", async () => {
    window.location.hash = "#/lessons/02";
    const App = await loadApp();
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "An LED on the breadboard" }, LOAD),
    ).toBeTruthy();

    const first = screen.getAllByRole("checkbox")[0]!;
    await userEvent.click(first);
    expect(JSON.parse(localStorage.getItem("esp-ticks") ?? "{}")).toEqual({ "02-0": true });
    expect(localStorage.getItem("esp-lesson")).toBe('"02"');
  });

  it("opens a learning path on another board and returns to its syllabus", async () => {
    window.location.hash = "#/study?for=arduino-uno-r3";
    const App = await loadApp();
    render(<App />);
    const lesson = await screen.findByRole("link", { name: "Blink the LED L on D13" }, LOAD);
    expect(screen.queryByRole("heading", { name: "First steps with ESP32-S3" })).toBeNull();
    await userEvent.click(lesson);
    expect(await screen.findByRole("heading", { name: "Before you start" }, LOAD)).toBeTruthy();
    expect(localStorage.getItem("firmlab-board")).toBe('"arduino-uno-r3"');
    await userEvent.click(screen.getByRole("link", { name: "Back to the syllabus" }));
    expect(await screen.findByRole("heading", { name: "First circuits with Arduino Uno" }, LOAD)).toBeTruthy();
    expect(window.location.hash).toContain("module=unoStart");
  });

  it("finds lessons by a normalized topic and applies a shareable mode filter", async () => {
    window.location.hash = "#/resources?q=I%C2%B2C&kind=lesson&for=raspberry-pi-5&mode=browserPython";
    const App = await loadApp();
    render(<App />);
    const result = await screen.findByRole("link", { name: /RPI-23/ }, LOAD);
    expect(result.getAttribute("href")).toContain("board=raspberry-pi-5");
    expect(screen.queryByRole("link", { name: /SEN-01/ })).toBeNull();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Practice mode" }), "emulation");
    expect(await screen.findByText("No resources match these filters.", undefined, LOAD)).toBeTruthy();
    expect(window.location.hash).toContain("mode=emulation");
  });

  it("shows a 404 for an unknown lesson", async () => {
    window.location.hash = "#/lessons/Z9";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByText("Nothing on this pin.", undefined, LOAD)).toBeTruthy();
  });

  it("shows a board from its pack", async () => {
    window.location.hash = "#/boards/esp32-s3-devkitc1";
    const App = await loadApp();
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "ESP32-S3-DevKitC-1 v1.0 (N16R8)" }, LOAD),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "ESP32-S3 Technical Reference Manual" })).toBeTruthy();
    expect(screen.getByText("Runs in QEMU ESP32-S3 (on the runner), with what its labs tested.")).toBeTruthy();
    expect(screen.getAllByRole("status").some((s) => s.textContent?.includes("On your bench"))).toBe(true);
    expect(screen.getByRole("heading", { name: "Labs for this board" })).toBeTruthy();
  });

  it("switching board switches its labs and the datasheet section", async () => {
    window.location.hash = "#/boards";
    const App = await loadApp();
    render(<App />);
    // The gallery: one click puts the NUCLEO on the bench and opens its page, with its labs.
    await userEvent.click(await screen.findByRole("link", { name: "NUCLEO-G474RE" }, LOAD));
    expect(localStorage.getItem("firmlab-board")).toBe('"nucleo-g474re"');
    expect(await screen.findByRole("heading", { name: "Labs for this board" }, LOAD)).toBeTruthy();
    expect((await screen.findAllByText("ST-26", undefined, LOAD)).length).toBeGreaterThan(0);
    // The board is picked in the sections that depend on it, not in the top bar.
    expect(screen.queryByRole("button", { name: "Active board: NUCLEO-G474RE. Change board" })).toBeNull();
    // The datasheet section shows the NUCLEO's own microcontroller (its chip.json, Etapa 13.9),
    // citing ST's documents, not the ESP32-S3's pages.
    const nav = screen.getByRole("navigation", { name: /section/i });
    await userEvent.click(within(nav).getByRole("link", { name: /datasheet/i }));
    expect(await screen.findByRole("heading", { level: 1, name: "Inside the STM32G474RE" }, LOAD)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Active board: NUCLEO-G474RE. Change board" })).toBeTruthy();
  });

  it("on the NUCLEO, the datasheet lists the boards and ST's documents, and the labs are its own", async () => {
    localStorage.setItem("firmlab-board", '"nucleo-g474re"');
    window.location.hash = "#/datasheet";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Inside the STM32G474RE" }, LOAD)).toBeTruthy();
    // The board menu lists the sensors after the microprocessors, each a link to its card.
    await userEvent.click(screen.getByRole("button", { name: "Active board: NUCLEO-G474RE. Change board" }));
    // The menu opens after the click's render: wait for it (Etapa 21.7, it raced under load).
    const groups = (await screen.findAllByRole("group", undefined, LOAD)).map((g) => g.getAttribute("aria-labelledby") ?? "");
    expect(groups.map((g) => document.getElementById(g)?.textContent)).toEqual(["Microcontrollers", "Microprocessors (Linux)", "Sensors"]);
    expect(screen.getByRole("menuitem", { name: /BME688/ }).getAttribute("href")).toContain("/boards/sensors?sensor=bme688");
    await userEvent.keyboard("{Escape}");
    expect(screen.getAllByRole("link", { name: /STM32G474xB\/xC\/xE datasheet \(DS12288 Rev 6\) on its maker's site/ }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/ESP32-S3/)).toBeNull();

    // The labs map shows the board's own track.
    const nav = screen.getByRole("navigation", { name: /section/i });
    await userEvent.click(within(nav).getByRole("link", { name: /labs/i }));
    expect((await screen.findAllByText("STM32 timers & UART", undefined, LOAD)).length).toBeGreaterThan(0);
    expect(screen.queryByText("RFID & NFC")).toBeNull();

  });

  it("on the NUCLEO, a lesson draws its pinout and the board page lists ST's documents", async () => {
    localStorage.setItem("firmlab-board", '"nucleo-g474re"');
    // A lesson draws the Nucleo's pinout, with the pin it uses.
    window.location.hash = "#/lessons/ST-21";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByText("NUCLEO-G474RE pinout", undefined, LOAD)).toBeTruthy();
    expect(screen.getAllByText("D12 PA6").length).toBeGreaterThan(0);

    // The board page lists ST's documents.
    window.location.hash = "#/boards/nucleo-g474re";
    expect(
      await screen.findByRole("link", { name: "UM2505: STM32G4 Nucleo-64 boards (MB1367)" }, LOAD),
    ).toBeTruthy();
    // Etapa 17.1: back on the default time limit; its slowness was the DOM dump of each retry
    // (src/test/setup.ts).
  });

  it("says why a Raspberry Pi lab cannot run in the browser (Etapa 15.3)", async () => {
    localStorage.setItem("firmlab-board", '"raspberry-pi-5"');
    // RPI-26 runs since Etapa 18.7 (NumPy loaded on demand): RPI-27 and RPI-24 still cannot.
    window.location.hash = "#/lessons/RPI-27";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByText(/cannot listen on a port/, undefined, LOAD)).toBeTruthy();
    window.location.hash = "#/lessons/RPI-24";
    expect(await screen.findByText(/cannot listen on a port/, undefined, LOAD)).toBeTruthy();
  });

  it("reads the theory and goes from a section to its lab", async () => {
    // The NUCLEO is active: an ESP-IDF lab is not drawn on it, nor silently on another board.
    localStorage.setItem("firmlab-board", '"nucleo-g474re"');
    window.location.hash = "#/theory";
    const App = await loadApp();
    render(<App />);
    await userEvent.click(
      await screen.findByRole("link", { name: "Embedded Systems and Firmware Engineering Handbook" }, LOAD),
    );
    const contents = await screen.findByRole("navigation", { name: "Contents" }, LOAD);
    await userEvent.click(within(contents).getByRole("link", { name: /ESP-21 – GPIO interrupt/ }));

    // The section: its text from the LaTeX, a box, a code listing, and the lab that practises it.
    await screen.findByText("Objective and scope", undefined, LOAD);
    expect(
      screen.getByRole("heading", { level: 2, name: /ESP-21 – GPIO interrupt to a bounded FreeRTOS queue/ }),
    ).toBeTruthy();
    expect(screen.getByText("Objective and scope")).toBeTruthy();
    expect(screen.getByText(/xQueueSendFromISR copies a small value/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "Diagram: GPIO edge, ISR-safe queue, FreeRTOS task" })).toBeTruthy();
    // Without the PDF (tests do not build it) the reader shows the web version, its chapters beside it.
    expect(screen.getByText(/has no PDF of the handbooks/)).toBeTruthy();
    const chapters = screen.getByRole("navigation", { name: "Chapters" });
    expect(within(chapters).getByRole("link", { current: true }).textContent).toMatch(/ESP-21/);
    const practice = screen.getByRole("region", { name: "Put it into practice" });
    await userEvent.click(within(practice).getByRole("link", { name: /ESP-21/ }));

    // ESP-21 is written for the ESP32-S3: with the NUCLEO active it says so, and offers the switch.
    expect(
      await screen.findByRole("heading", { name: "ESP-21 is written for the ESP32-S3 DevKitC" }, LOAD),
    ).toBeTruthy();
    expect(window.location.hash).toMatch(/^#\/lessons\/ESP-21\b/);
    expect(screen.queryByText("ESP32-S3 DevKitC pinout")).toBeNull();
  });

  it("switches to the lab's board, and the lab leads back to its theory", async () => {
    localStorage.setItem("firmlab-board", '"nucleo-g474re"');
    window.location.hash = "#/lessons/ESP-21";
    const App = await loadApp();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /Switch to the ESP32-S3 DevKitC/ }, LOAD));

    // The lab: honest about its state, on the ESP32-S3's pinout, with its theory linked back.
    expect(
      await screen.findByRole("heading", { name: "GPIO interrupt to a bounded FreeRTOS queue" }, LOAD),
    ).toBeTruthy();
    expect(screen.getAllByText("not yet tested").length).toBeGreaterThan(0);
    expect(screen.getByText("ESP32-S3 DevKitC pinout")).toBeTruthy();
    const theory = await screen.findByRole("region", { name: "Theory behind this lab" }, LOAD);
    expect(within(theory).getAllByRole("link").length).toBeGreaterThan(1);
    expect(localStorage.getItem("firmlab-board")).toBe('"esp32-s3-devkitc1"');
  });

  it("shows a 404 for an unknown theory section", async () => {
    window.location.hash = "#/theory/firmware-v9/no-such-section";
    const App = await loadApp();
    render(<App />);
    expect(
      await screen.findByText("No theory section called “firmware-v9/no-such-section”", undefined, LOAD),
    ).toBeTruthy();
  });

  it("practises PCB design: the tutorial library and stepper, a calculator and the reference DRC error", async () => {
    window.location.hash = "#/pcb";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "PCB design in practice" }, LOAD)).toBeTruthy();
    // Etapa 15.2: the home's route; a station opens the library filtered by its topic, in the URL.
    const route = screen.getByRole("region", { name: "Your route" });
    await userEvent.click(within(route).getByRole("link", { name: /Step 3\s*Power/ }));
    const library = await screen.findByRole("region", { name: "Tutorial library" }, LOAD);
    expect(window.location.hash).toMatch(/#\/pcb\/tutorials\?group=power/);
    expect(within(library).getByRole("button", { name: "Power" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(library).getByRole("status").textContent).toMatch(/3 of 16 tutorials/);
    // The library: all topics, then filtered by search.
    await userEvent.click(within(library).getByRole("button", { name: "All" }));
    await vi.waitFor(() => expect(screen.getByRole("status", { name: "" }).textContent).toMatch(/16 of 16 tutorials/));
    await userEvent.type(screen.getByRole("searchbox", { name: /Search/ }), "Gerber");
    await vi.waitFor(() => expect(screen.getByRole("status", { name: "" }).textContent).toMatch(/1 of 16 tutorials/));
    await userEvent.click(screen.getByRole("link", { name: /Verified Gerber/ }));

    // A tutorial: one screen at a time, each step marked done and remembered.
    expect(await screen.findByRole("heading", { name: "Before you start" }, LOAD)).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Progress through the tutorial" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(await screen.findByRole("heading", { name: /Step 1 of 10/ })).toBeTruthy();
    expect(window.location.hash).toMatch(/step=2/);
    const mark = screen.getByRole("button", { name: /Mark done/ });
    await userEvent.click(mark);
    expect(mark.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("firmlab-pcb-ticks")).toMatch(/:s0-0":true/);

    // The calculators: a list, each on its own page with the handbook's worked example by default,
    // its inputs in the URL, and a way back to the list.
    window.location.hash = "#/pcb/calculators";
    await userEvent.click(await screen.findByRole("link", { name: "Trace width from voltage drop" }, LOAD));
    const trace = await screen.findByRole("region", { name: "Trace width from voltage drop" }, LOAD);
    expect(within(trace).getByText("1.762 mm")).toBeTruthy();
    const current = within(trace).getByRole("textbox", { name: /Current/ });
    await userEvent.clear(current);
    await userEvent.type(current, "5");
    await vi.waitFor(() => expect(window.location.hash).toMatch(/current=5/));
    expect(screen.getByRole("link", { name: "All calculators" }).getAttribute("href")).toMatch(/^#\/pcb\/calculators/);

    // The reference project's error copy: KiCad's own report, explained.
    window.location.hash = "#/pcb/reference";
    await userEvent.click(await screen.findByRole("button", { name: "Shield with a DRC error" }, LOAD));
    const drc = screen.getByRole("region", { name: "DRC (board)" });
    // Etapa 15.2: the count, and the violations grouped under their severity.
    expect(within(drc).getAllByText("1 error")).toHaveLength(2);
    expect(screen.getByText("1 error, 0 warnings")).toBeTruthy();
    expect(within(drc).getByText(/actual 0.1000 mm/)).toBeTruthy();
  });

  it("shows a 404 for an unknown PCB tutorial", async () => {
    window.location.hash = "#/pcb/tutorials/no-such-tutorial";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByText("No PCB tutorial called “no-such-tutorial”", undefined, LOAD)).toBeTruthy();
  });

  it("shows a 404 for an unknown board", async () => {
    window.location.hash = "#/boards/z80-board";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByText("No board called “z80-board”", undefined, LOAD)).toBeTruthy();
  });

  it("opens on the platform overview: what it does, how, the boards and where you left off", async () => {
    localStorage.setItem("esp-lesson", '"02"');
    window.location.hash = "#/";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "FirmLab" }, LOAD)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Start learning" }).getAttribute("href")).toBe("#/study");
    // No board picker on the home page: it lives in the labs and the datasheet.
    expect(screen.queryByRole("button", { name: /Change board/ })).toBeNull();
    const features = screen.getByRole("region", { name: "What each section is for" });
    const hrefs = within(features).getAllByRole("link").map((a) => a.getAttribute("href")?.split("?")[0]);
    expect(hrefs).toEqual(["#/lessons", "#/datasheet", "#/theory", "#/pcb", "#/boards", "#/settings", "#/help"]);
    expect(within(features).getByRole("button", { name: "PhD Radrigan, your tutor" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "How it works" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "NUCLEO-G474RE" })).toBeTruthy();
    const resume = screen.getByRole("region", { name: "Continue where you left off" });
    expect(within(resume).getByRole("link", { name: /Continue the lab/ }).getAttribute("href")).toMatch(/^#\/lessons\/02/);
  });

  it("opens Labs on its entry: the two ways in, where you left off and what there is", async () => {
    localStorage.setItem("esp-lesson", '"02"');
    window.location.hash = "#/lessons";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Learn step by step, then build your own" }, LOAD)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Go to Guided/ }).getAttribute("href")).toBe("#/lessons/guided");
    expect(screen.getByRole("link", { name: /Go to Projects/ }).getAttribute("href")).toBe("#/lessons/projects");
    expect(screen.getByText("Pick up where you left off")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Continue the lab/ }).getAttribute("href")).toBe("#/lessons/02");
    // Counted from the packs: one row per board.
    expect(screen.getByRole("rowheader", { name: "Arduino Uno R3" })).toBeTruthy();
  });

  // Last: the language it switches to outlives the test (its router keeps the page URL).
  it("keeps Settings as a gear in the top bar, not among the sections", async () => {
    window.location.hash = "#/lessons";
    const App = await loadApp();
    render(<App />);
    const nav = await screen.findByRole("navigation", { name: /section/i }, LOAD);
    const sections = within(nav).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(sections).toEqual(["#/lessons", "#/datasheet", "#/theory", "#/pcb", "#/boards"]);
    const gear = screen.getByRole("link", { name: "Settings" });
    expect(gear.getAttribute("href")).toBe("#/settings");
    expect(gear.getAttribute("aria-current")).toBeNull();
    await userEvent.click(gear);
    expect(await screen.findByRole("heading", { name: "Make the platform yours" }, LOAD)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
  });

  it("gives Guided its own page, with the way back to Labs", async () => {
    window.location.hash = "#/lessons/guided";
    const App = await loadApp();
    render(<App />);
    // Waiting by role walks this page's 5000 elements on every retry: wait by text, then ask by role.
    await screen.findAllByText("All labs", undefined, LOAD);
    expect(screen.getByRole("heading", { name: "All labs" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Several boards" })).toBeTruthy();
    const crumbs = screen.getByRole("navigation", { name: "Where you are" });
    await userEvent.click(within(crumbs).getByRole("link", { name: "Labs" }));
    // Not a findBy*: leaving this page of 5000 elements it took 5 s here, and 0.4 s waiting for the title.
    await vi.waitFor(() => expect(document.title).toBe("Labs · FirmLab"), LOAD);
    expect(screen.getByRole("link", { name: /Go to Projects/ })).toBeTruthy();
  });

  it("gives Projects its own page, with the way back", async () => {
    localStorage.setItem(
      "firmlab-projects",
      JSON.stringify([{ id: "p1", name: "Greenhouse", created: "2026-12-07T10:00:00.000Z", updated: "2026-12-07T10:00:00.000Z", boards: [], links: [], increments: [], snapshots: [] }]),
    );
    window.location.hash = "#/lessons";
    const App = await loadApp();
    render(<App />);
    await userEvent.click(await screen.findByRole("link", { name: /Go to Projects/ }, LOAD));
    expect(await screen.findByRole("heading", { name: "Your projects" }, LOAD)).toBeTruthy();
    expect(window.location.hash.split("?")[0]).toBe("#/lessons/projects");
    expect(screen.getByRole("link", { name: "Greenhouse" })).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Where you are" })).getByText("Projects").getAttribute("aria-current")).toBe("page");
  });

  it("still opens an old project link", async () => {
    localStorage.setItem(
      "firmlab-projects",
      JSON.stringify([{ id: "p1", name: "Greenhouse", created: "2026-12-07T10:00:00.000Z", updated: "2026-12-07T10:00:00.000Z", boards: [], links: [], increments: [], snapshots: [] }]),
    );
    window.location.hash = "#/integration/p1";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByDisplayValue("Greenhouse", undefined, LOAD)).toBeTruthy();
    expect(window.location.hash.split("?")[0]).toBe("#/lessons/projects/p1");
  });

  it("opens a shared link in its language, then keeps the language in the URL", async () => {
    window.location.hash = "#/lessons/02?lang=es";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Un LED en la protoboard" }, LOAD)).toBeTruthy();
    expect(document.documentElement.lang).toBe("es");
    expect(localStorage.getItem("esp-locale")).toBe('"es"');

    // An in-app link carries no ?lang: the URL gets it back once the page has loaded.
    await (await import("./router")).router.navigate("/lessons/01");
    await vi.waitFor(() => expect(window.location.hash).toBe("#/lessons/01?lang=es&board=esp32-s3-devkitc1"));
  });

  it("brings back in English a reader who had picked a removed language (Etapa 14.5)", async () => {
    localStorage.setItem("esp-locale", '"fr"');
    window.location.hash = "#/lessons/02";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "An LED on the breadboard" }, LOAD)).toBeTruthy();
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });
});
