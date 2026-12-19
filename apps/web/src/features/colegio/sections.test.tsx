import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DataRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Etapa 24.1, through the real router: the welcome page, the two tabs, and a fixed section.
const LOAD = { timeout: 15_000 };
let router: DataRouter | null = null;

async function loadApp(config: unknown = null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL) =>
      String(url).includes("local-config.json") && config
        ? new Response(JSON.stringify(config))
        : new Response(JSON.stringify({ overview: [], facts: [], entries: [] })),
    ),
  );
  await (await import("@/i18n/i18n")).initI18n();
  await (await import("@/platform/services")).loadLocalConfig();
  router = (await import("@/app/router")).router;
  return (await import("@/app/App")).App;
}

describe("the two sections", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  });
  afterEach(() => {
    router?.dispose();
    router = null;
  });

  it("shows the front page the first time, keeps the answer, and the logo leads back to it (28.1.3)", async () => {
    window.location.hash = "#/";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: /^Learn to program microcontrollers by doing/ }, LOAD)).toBeTruthy();
    // The front page stands alone: no section tabs, no section menu, and its own footer.
    expect(screen.queryByRole("navigation", { name: "University or School" })).toBeNull();
    expect(screen.getByRole("link", { name: "Code on GitHub" }).getAttribute("href")).toBe("https://github.com/lucianoradrigan/FirmLab");
    expect(screen.queryByRole("heading", { name: "Videos" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Enter School" }));
    expect(await screen.findByRole("heading", { name: "School", level: 1 }, LOAD)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("firmlab-section") ?? "null")).toBe("colegio");
    const tabs = screen.getByRole("navigation", { name: "University or School" });
    expect(within(tabs).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["#/", "#/colegio"]);
    // In School the menu is its own and the University sections are not offered.
    expect(screen.queryByRole("link", { name: "Datasheet" })).toBeNull();
    expect(screen.queryByRole("link", { name: "PCB" })).toBeNull();
    // The logo: back to the front page, whatever was chosen.
    await userEvent.click(screen.getByRole("link", { name: /FirmLab · Home/ }));
    expect(await screen.findByRole("button", { name: "Enter University" }, LOAD)).toBeTruthy();
    expect(window.location.hash).toMatch(/^#\/inicio(\?|$)/);
  });

  it("whoever chose before goes straight to their section", async () => {
    localStorage.setItem("firmlab-section", '"colegio"');
    window.location.hash = "#/";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "School", level: 1 }, LOAD)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enter School" })).toBeNull();
  });

  it("24.1's welcome address leads to the front page", async () => {
    window.location.hash = "#/bienvenida";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("button", { name: "Enter School" }, LOAD)).toBeTruthy();
    expect(window.location.hash).toMatch(/^#\/inicio(\?|$)/);
  });

  it("keeps University's addresses: a lesson opens as before, with the University tab current", async () => {
    window.location.hash = "#/lessons/02";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "An LED on the breadboard" }, LOAD)).toBeTruthy();
    const tabs = screen.getByRole("navigation", { name: "University or School" });
    expect(within(tabs).getByRole("link", { name: /^University/ }).getAttribute("aria-current")).toBe("true");
  });

  it("with School fixed by the course, shows no tabs and leads University pages to School", async () => {
    window.location.hash = "#/datasheet";
    const App = await loadApp({ section: "colegio" });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "School", level: 1 }, LOAD)).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "University or School" })).toBeNull();
  });

  it("with a fixed section there is no front page: it and the logo go to the section", async () => {
    window.location.hash = "#/inicio";
    const App = await loadApp({ section: "colegio" });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "School", level: 1 }, LOAD)).toBeTruthy();
    expect(screen.getByRole("link", { name: /FirmLab · Home/ }).getAttribute("href")).toBe("#/colegio");
  });
});
