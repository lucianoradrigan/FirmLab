import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DataRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WARM_MS, warmApp } from "@/test/warm-app";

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
  beforeAll(warmApp, WARM_MS);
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
    // Etapa 28.1.9: the demo videos of the University labs (an English voice), captions in the page's language by default and the other
    // language to choose; their files come with the app (no Internet). Etapa 28.2: each is a still until played (on YouTube when online),
    // and its local copy is a click away.
    const videos = screen.getByRole("heading", { name: "See FirmLab in video" }).closest("section")!;
    expect(within(videos).getAllByRole("button", { name: /^Play «/ })).toHaveLength(4);
    // V5 and V6 are not on YouTube yet: those two are their local copy from the start.
    expect(videos.querySelectorAll("iframe")).toHaveLength(0);
    expect(videos.querySelectorAll("video")).toHaveLength(2);
    for (const b of within(videos).getAllByRole("button", { name: "Watch the local copy (offline)" })) await userEvent.click(b);
    const players = videos.querySelectorAll("video");
    expect(players).toHaveLength(6);
    for (const v of players) {
      expect(v.querySelector("source")?.getAttribute("src")).toMatch(/v\d-[a-z0-9-]+\.mp4$/);
      expect(v.hasAttribute("muted")).toBe(false);
      expect(v.getAttribute("poster")).toMatch(/\.webp$/);
      const tracks = [...v.querySelectorAll("track")];
      expect(tracks.map((t) => [t.getAttribute("srclang"), t.hasAttribute("default")])).toEqual([["en", true], ["es", false]]);
      for (const t of tracks) expect(t.getAttribute("src")).toMatch(/\.(en|es)\.vtt$/);
      expect(v.querySelector("source")?.getAttribute("src")).not.toMatch(/^https?:/);
    }
    expect(within(videos).getByText("FirmLab in two minutes: the University labs, guided and multi-board")).toBeTruthy();
    await userEvent.click(screen.getAllByRole("button", { name: "Enter School" })[0]!);
    expect(await screen.findByRole("heading", { name: "School", level: 1 }, LOAD)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("firmlab-section") ?? "null")).toBe("colegio");
    const tabs = screen.getByRole("navigation", { name: "University or School" });
    expect(within(tabs).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["#/", "#/colegio"]);
    // In School the menu is its own and the University sections are not offered.
    expect(screen.queryByRole("link", { name: "Datasheet" })).toBeNull();
    expect(screen.queryByRole("link", { name: "PCB" })).toBeNull();
    // The logo: back to the front page, whatever was chosen.
    await userEvent.click(screen.getByRole("link", { name: /FirmLab · Home/ }));
    expect((await screen.findAllByRole("button", { name: "Enter University" }, LOAD)).length).toBeGreaterThan(0);
    expect(window.location.hash).toMatch(/^#\/inicio(\?|$)/);
  });

  it("whoever chose before goes straight to their section", async () => {
    localStorage.setItem("firmlab-section", '"colegio"');
    window.location.hash = "#/";
    const App = await loadApp();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "School", level: 1 }, LOAD)).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: "Enter School" })).toHaveLength(0);
  });

  it("24.1's welcome address leads to the front page", async () => {
    window.location.hash = "#/bienvenida";
    const App = await loadApp();
    render(<App />);
    expect((await screen.findAllByRole("button", { name: "Enter School" }, LOAD)).length).toBeGreaterThan(0);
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
