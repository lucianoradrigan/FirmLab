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

  it("asks «University or School?» the first time and keeps the answer", async () => {
    window.location.hash = "#/";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "University or School?" }, LOAD)).toBeTruthy();
    const tabs = screen.getByRole("navigation", { name: "University or School" });
    expect(within(tabs).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["#/", "#/colegio"]);
    await userEvent.click(screen.getByRole("button", { name: /^School/ }));
    expect(await screen.findByRole("heading", { name: "School", level: 1 }, LOAD)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("firmlab-section") ?? "null")).toBe("colegio");
    // In School the menu is its own and the University sections are not offered.
    expect(screen.queryByRole("link", { name: "Datasheet" })).toBeNull();
    expect(screen.queryByRole("link", { name: "PCB" })).toBeNull();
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
});
