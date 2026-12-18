import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AssistantHealth } from "@/domain/assistant/assistant-api";
import { initI18n } from "@/i18n/i18n";
import AssistantPanel from "./AssistantPanel";
import { screenContext } from "./screen-context";

// The full drawing is 950 KB of paths: the tests only need it to load.
vi.mock("@/assets/assistant/phd-radrigan.svg?raw", () => ({ default: '<svg viewBox="-24 -24 1360 1247"><g id="avatar"></g></svg>' }));

const ready: AssistantHealth = {
  enabled: true,
  llm: true,
  model: "qwen3.5:9b",
  embedModel: "qwen3-embedding:0.6b",
  missing: [],
  index: { chunks: 1651, model: "qwen3-embedding:0.6b", built: "2026-12-04T20:00:00" },
};

function sse(blocks: [string, unknown][]): Response {
  const text = blocks.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("");
  return new Response(text, { status: 200 });
}

function show(health: AssistantHealth | null, reachable = true, at = "/lessons/ST-26/code") {
  const router = createMemoryRouter(
    [{ path: "*", element: <AssistantPanel open health={health} reachable={reachable} onClose={() => {}} /> }],
    { initialEntries: [at] },
  );
  return render(<RouterProvider router={router} />);
}

beforeAll(async () => {
  // jsdom may lack the non-modal show(); the panel only needs the open attribute.
  HTMLDialogElement.prototype.show ??= function show(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  await initI18n();
});
afterEach(() => {
  vi.unstubAllGlobals();
  screenContext.reset();
  sessionStorage.clear();
});

describe("AssistantPanel", () => {
  it("answers with citations that open the course, and sends the screen along", async () => {
    const fetch = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(
        sse([
          [
            "sources",
            {
              sources: [
                { n: 1, title: "ST-26 › Ring buffer", url: "/theory/firmware-v9/st-26?at=ring", kind: "theory", excerpt: "" },
                { n: 2, title: "Lab ST-26 › main.c", url: "/lessons/ST-26/code", kind: "lab", excerpt: "" },
              ],
            },
          ],
          ["token", { t: "La ISR solo guarda el byte en **el buffer** [1]" }],
          ["token", { t: " y `main` lo procesa [2]." }],
          ["done", { cited: [1, 2], uncited: false, model: "m" }],
        ]),
      ),
    );
    vi.stubGlobal("fetch", fetch);
    screenContext.publish("serial", "hola\nhola");
    show(ready);
    expect(await screen.findByText(/Context: ESP32-S3-DevKitC-1 v1.0 \(N16R8\)/)).toBeTruthy();
    expect(screen.getByText("Also sent: lesson ST-26 · serial monitor")).toBeTruthy();
    await userEvent.type(await screen.findByRole("textbox", { name: "Your question" }), "Why do I lose bytes?{Enter}");

    const cite = await screen.findByRole("link", { name: "Source 1: ST-26 › Ring buffer" });
    expect(cite.getAttribute("href")).toBe("/theory/firmware-v9/st-26?at=ring");
    expect(screen.getByText("el buffer").tagName).toBe("STRONG");
    expect(screen.getByText("2 sources")).toBeTruthy();

    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)) as {
      question: string;
      mode: string;
      context: { lesson: string; serial: string; board: string };
    };
    expect(body).toMatchObject({
      question: "Why do I lose bytes?",
      mode: "tutor",
      context: { lesson: "ST-26", serial: "hola\nhola", board: "esp32-s3-devkitc1" },
    });
  });

  it("shows a short example highlighted, labelled, and followed by the page that explains it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          sse([
            ["sources", { sources: [{ n: 1, title: "I2C › Register read", url: "/theory/firmware-v9/i2c", kind: "theory", excerpt: "" }] }],
            ["token", { t: "Write the register address, then read [1].\n\n```c\n// read one byte\nuint8_t value;\n```\n\nAdapt it [1]." }],
            ["links", { links: [{ route: "/lessons/ST-25", title: "ST-25 I2C", kind: "lesson" }] }],
            ["done", { cited: [1], uncited: false, model: "m", kind: "example", example: { lines: 2 } }],
          ]),
        ),
      ),
    );
    show(ready, true, "/");
    await userEvent.type(await screen.findByRole("textbox", { name: "Your question" }), "Show me an I2C read example{Enter}");
    const label = await screen.findByText("Example — adapt it, don't copy it");
    const code = label.closest("figure")?.querySelector("pre");
    if (!code) throw new Error("no example block");
    expect(code.textContent).toBe("// read one byte\nuint8_t value;");
    expect(code.querySelector("span[class*='syn-comment']")?.textContent).toBe("// read one byte");
    expect(screen.getAllByRole("link", { name: "ST-25 I2C" }).length).toBeGreaterThanOrEqual(1);
  });

  it("lets the student drop the board context, and add it back", async () => {
    const fetch = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(sse([["done", { cited: [], uncited: false, model: "m" }]])));
    vi.stubGlobal("fetch", fetch);
    show(ready, true, "/");
    await userEvent.click(screen.getByRole("button", { name: "Send without the board context" }));
    expect(screen.queryByText(/Context: ESP32/)).toBeNull();
    await userEvent.type(await screen.findByRole("textbox", { name: "Your question" }), "What is a stackup?{Enter}");
    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)) as { context: { board: string; boardName: string } };
    expect(body.context).toMatchObject({ board: "", boardName: "" });
    await userEvent.click(screen.getByRole("button", { name: /Add the board context back/ }));
    expect(screen.getByText(/Context: ESP32/)).toBeTruthy();
  });

  it("says where the model runs, when the API knows", () => {
    show({ ...ready, backend: "nvidia", device: "gpu" });
    expect(screen.getByText(/Local model qwen3\.5:9b · nothing leaves this computer · on the GPU \(nvidia\)/)).toBeTruthy();
  });

  it("says nothing about the device when the API does not report it", () => {
    show({ ...ready, backend: "cpu", device: null });
    expect(screen.queryByText(/on the (GPU|CPU)/)).toBeNull();
  });

  it("offers starters from elsewhere in the course, not only for the active board", () => {
    show(ready, true, "/pcb");
    expect(screen.getByRole("button", { name: "How do I compute the PWM frequency of an STM32 timer?" })).toBeTruthy();
  });

  it("warns about an answer without citations and explains errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(sse([["sources", { sources: [] }], ["token", { t: "No sé." }], ["done", { cited: [], uncited: true, model: "m" }]]))
        .mockResolvedValueOnce(sse([["error", { reason: "no_index" }]])),
    );
    show(ready);
    const box = screen.getByRole("textbox", { name: "Your question" });
    await userEvent.type(box, "first one{Enter}");
    expect(await screen.findByText(/cites no course source/)).toBeTruthy();
    await userEvent.type(box, "second one{Enter}");
    expect((await screen.findByRole("alert")).textContent).toMatch(/make assistant-index/);
  });

  it("starts from a suggested question, shows where to look, and keeps the session", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          sse([
            ["sources", { sources: [] }],
            ["token", { t: "Partial answer" }],
            ["replace", { text: "I stop here: the next part would be code.", reason: "code" }],
            ["links", { links: [{ route: "/lessons/02", title: "02 · LED", kind: "lesson" }] }],
            ["done", { cited: [], uncited: true, model: "m", refused: "code" }],
          ]),
        ),
      ),
    );
    const view = show(ready, true, "/pcb/check");
    await userEvent.click(screen.getByRole("button", { name: "How do I read the DRC report of my board?" }));
    expect(await screen.findByText("I stop here: the next part would be code.")).toBeTruthy();
    expect(screen.queryByText("Partial answer")).toBeNull();
    const where = screen.getByRole("navigation", { name: "Where to look" });
    expect(where.querySelector("a")?.getAttribute("href")).toBe("/lessons/02");
    // A refused answer is not flagged as "uncited".
    expect(screen.queryByText(/cites no course source/)).toBeNull();
    view.unmount();
    show(ready);
    expect(await screen.findByText("I stop here: the next part would be code.")).toBeTruthy();
  });

  it("follows Colegio's rules in Colegio: always tutor mode, its own starters, nivel sent (Etapa 24.5)", async () => {
    const fetch = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(sse([["sources", { sources: [] }], ["token", { t: "Una pista" }], ["done", { cited: [], uncited: true, model: "m", refused: null }]])),
    );
    vi.stubGlobal("fetch", fetch);
    show(ready, true, "/colegio/proyectos/COL-01");
    expect(screen.queryByRole("radio", { name: /direct/i })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Why does the LED need a resistor?" }));
    expect(await screen.findByText("Una pista")).toBeTruthy();
    const body = JSON.parse(String(fetch.mock.calls.at(-1)?.[1]?.body)) as { nivel: string; mode: string };
    expect(body).toMatchObject({ nivel: "colegio", mode: "tutor" });
  });

  it("explains, without commands, a guide that runs without its API", () => {
    show(null, false);
    expect(screen.getByText(/this copy of the guide runs without it/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Platform help" }).getAttribute("href")).toBe("/help");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says how to start the local LLM when it is off", () => {
    show({ ...ready, enabled: false, llm: false, index: null });
    expect(screen.getByText("make assistant-models")).toBeTruthy();
    expect(screen.getByText("make assistant-index")).toBeTruthy();
    expect(screen.getByText("make web-ai")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
