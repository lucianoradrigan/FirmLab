import { afterEach, describe, expect, it, vi } from "vitest";
import { type ChatEvent, streamChat, toChatEvent } from "./assistant-api";

const request = {
  question: "¿Qué es LEDC?",
  locale: "es",
  mode: "direct" as const,
  context: { route: "", title: "", lesson: "", board: "", boardName: "", serial: "", build: "", drc: "", step: "", project: "", i2c: "", diagnosis: "" },
  history: [],
};

function streamOf(pieces: string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of pieces) controller.enqueue(new TextEncoder().encode(p));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

afterEach(() => vi.unstubAllGlobals());

describe("toChatEvent", () => {
  it("validates each event", () => {
    expect(toChatEvent("token", '{"t":"x"}')).toEqual({ kind: "token", text: "x" });
    expect(toChatEvent("token", '{"t":1}')).toBeNull();
    expect(toChatEvent("queued", '{"position":2}')).toEqual({ kind: "queued", position: 2 });
    expect(toChatEvent("queued", '{"position":0}')).toBeNull();
    expect(toChatEvent("other", "{}")).toBeNull();
    expect(toChatEvent("error", "not json")).toBeNull();
    expect(toChatEvent("replace", '{"text":"ok","reason":"code"}')).toEqual({ kind: "replace", text: "ok", reason: "code" });
    expect(toChatEvent("links", '{"links":[{"route":"/help","title":"Help","kind":"page"}]}')).toEqual({
      kind: "links",
      links: [{ route: "/help", title: "Help", kind: "page" }],
    });
    expect(toChatEvent("done", '{"cited":[],"uncited":false,"model":"m","refused":"off_topic"}')).toMatchObject({
      refused: "off_topic",
    });
  });
});

describe("streamChat", () => {
  it("reports sources, tokens and done", async () => {
    const source = { n: 1, title: "LEDC", url: "/theory/a/b", kind: "theory", excerpt: "…" };
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          streamOf([
            `event: sources\ndata: ${JSON.stringify({ sources: [source] })}\n\nevent: token\ndata: {"t":"PWM "}\n\n`,
            'event: token\ndata: {"t":"[1]"}\n\nevent: done\ndata: {"cited":[1],"uncited":false,"model":"m"}\n\n',
          ]),
        ),
      ),
    );
    const events: ChatEvent[] = [];
    await streamChat(request, (e) => events.push(e));
    expect(events).toEqual([
      { kind: "sources", sources: [source] },
      { kind: "token", text: "PWM " },
      { kind: "token", text: "[1]" },
      { kind: "done", cited: [1], uncited: false, refused: null },
    ]);
  });

  it("says when the stream ends without an answer", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(streamOf(['event: token\ndata: {"t":"a"}\n\n']))));
    const events: ChatEvent[] = [];
    await streamChat(request, (e) => events.push(e));
    expect(events.at(-1)).toEqual({ kind: "error", reason: "interrupted" });
  });

  it("maps a busy server and a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 429 }))));
    const events: ChatEvent[] = [];
    await streamChat(request, (e) => events.push(e));
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("down"))));
    await streamChat(request, (e) => events.push(e));
    expect(events).toEqual([
      { kind: "error", reason: "busy" },
      { kind: "error", reason: "llm_offline" },
    ]);
  });
});
