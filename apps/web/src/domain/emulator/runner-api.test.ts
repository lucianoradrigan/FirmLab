import { afterEach, describe, expect, it, vi } from "vitest";
import { type BuildResult, buildFirmware, emulatorSocketUrl, firmwareDownloadUrl, RunnerError } from "./runner-api";

const ok: BuildResult = {
  id: "0123456789abcdef",
  board: "nucleo-g474re",
  lab: "ST-26",
  format: "elf",
  ok: true,
  timedOut: false,
  ms: 2400,
  log: "",
  diagnostics: [],
  firmware: "api/build/0123456789abcdef/firmware",
};

afterEach(() => vi.unstubAllGlobals());

describe("runner api", () => {
  it("opens the emulator socket on the page's origin", () => {
    expect(emulatorSocketUrl("http://localhost:5180/#/lessons/02")).toBe("ws://localhost:5180/api/emulate");
    expect(emulatorSocketUrl("https://labs.example.edu/guide/")).toBe("wss://labs.example.edu/api/emulate");
  });

  it("validates a build result", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(ok), { status: 200 })));
    await expect(buildFirmware({ board: "nucleo-g474re", lab: "ST-26", files: { "main.c": "" } })).resolves.toEqual(ok);
    expect(firmwareDownloadUrl(ok)).toBe("/api/build/0123456789abcdef/firmware");
    expect(firmwareDownloadUrl({ ...ok, ok: false, firmware: null })).toBeNull();
  });

  it("turns a refusal into its reason code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "bad_file_name" }), { status: 422 })));
    const error = await buildFirmware({ board: "b", lab: "l", files: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RunnerError);
    expect((error as RunnerError).reason).toBe("bad_file_name");
  });

  it("survives a proxy error page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Bad gateway", { status: 502 })));
    const error = await buildFirmware({ board: "b", lab: "l", files: {} }).catch((e: unknown) => e);
    expect((error as RunnerError).reason).toBe("failed");
  });
});
