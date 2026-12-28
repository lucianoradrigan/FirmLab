import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18next from "i18next";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { chosenSection } from "@/platform/section";
import { Portada } from "./Portada";

// Etapa 28.2: the front page explains the platform (diagram, what can be done, resources), shows the
// videos without loading YouTube until one is played, and leads to both sections.

function renderPortada() {
  const router = createMemoryRouter(
    [
      { path: "/", element: <Portada /> },
      { path: "*", element: <p>another page</p> },
    ],
    { initialEntries: ["/"] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("the front page", () => {
  beforeAll(async () => {
    await i18next.loadNamespaces(["home"]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("explains what FirmLab does, what can be done and its resources", async () => {
    renderPortada();
    expect(await screen.findByRole("heading", { level: 2, name: "What FirmLab does" })).toBeTruthy();
    const diagram = screen.getByRole("figure", { name: /The path of a lab or a project/ });
    const steps = within(diagram).getAllByRole("listitem").filter((li) => li.parentElement?.tagName === "OL");
    expect(steps.map((s) => s.querySelector("strong")?.textContent)).toEqual([
      "You write the code",
      "You wire it",
      "You test it",
      "It goes to the real board",
    ]);
    expect(within(diagram).getByText("QEMU")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "What you can do" })).toBeTruthy();
    const resources = screen.getByRole("region", { name: "Resources" });
    expect(within(resources).getByRole("link", { name: /Boards/ }).getAttribute("href")).toBe("/boards");
    expect(within(resources).getByRole("link", { name: /School projects/ }).getAttribute("href")).toBe("/colegio");
  });

  it("loads nothing from YouTube until a video is played, then plays it there or offline", async () => {
    renderPortada();
    const user = userEvent.setup();
    const videos = await screen.findByRole("region", { name: "See FirmLab in video" });
    expect(within(videos).queryAllByTitle(/FirmLab/).filter((e) => e.tagName === "IFRAME")).toHaveLength(0);
    const plays = within(videos).getAllByRole("button", { name: /^Play «/ });
    expect(plays).toHaveLength(4);
    // the two not on YouTube yet play from the app
    expect(videos.querySelectorAll("video")).toHaveLength(2);
    const watch = within(videos).getAllByRole("link", { name: /Watch on YouTube/ });
    expect(watch[0]?.getAttribute("href")).toBe("https://www.youtube.com/watch?v=sTPrFMqBXa0");

    // online: the first video on YouTube, without cookies, with captions
    await user.click(plays[0]!);
    const frame = videos.querySelector("iframe");
    expect(frame?.getAttribute("src")).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/sTPrFMqBXa0\?.*cc_load_policy=1/);

    // offline: the copy bundled with the app
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await user.click(within(videos).getAllByRole("button", { name: /^Play «/ })[0]!);
    expect(videos.querySelectorAll("video")).toHaveLength(3);
    expect(videos.querySelectorAll("iframe")).toHaveLength(1);
  });

  it("leads to each section from the top of the page and keeps the choice", async () => {
    const router = renderPortada();
    const user = userEvent.setup();
    const hero = (await screen.findByRole("heading", { level: 1 })).closest("header")!;
    await user.click(within(hero).getByRole("button", { name: "Enter School" }));
    expect(router.state.location.pathname).toBe("/colegio");
    expect(chosenSection()).toBe("colegio");
  });
});
