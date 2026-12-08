import { describe, expect, it } from "vitest";
import { createSseParser } from "./sse";

describe("createSseParser", () => {
  it("joins events split across chunks", () => {
    const parser = createSseParser();
    expect(parser.push('event: token\ndata: {"t":"Ho')).toEqual([]);
    expect(parser.push('la"}\n\nevent: done\r\ndata: {}\r\n\r\n')).toEqual([
      { event: "token", data: '{"t":"Hola"}' },
      { event: "done", data: "{}" },
    ]);
  });

  it("skips comments and blocks without data", () => {
    const parser = createSseParser();
    expect(parser.push(": ping\n\nevent: x\n\ndata: a\ndata: b\n\n")).toEqual([
      { event: "message", data: "a\nb" },
    ]);
  });
});
