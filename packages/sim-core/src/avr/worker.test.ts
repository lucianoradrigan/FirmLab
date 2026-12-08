import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createWebSocketAdapter } from "../websocket.ts";
import { AVR8JS_PERIPHERALS } from "./machine.ts";
import { type Clock, serveAvr } from "./worker.ts";
import { workerSocket } from "./worker-socket.ts";

const blink = readFileSync(new URL("../../fixtures/uno/UNO-01.hex", import.meta.url), "utf8");

/** A worker in the same thread, on a clock the test moves by hand. */
function fakeWorker(gapMs = 10) {
  let now = 0;
  let tick: (() => void) | null = null;
  const clock: Clock = {
    now: () => now,
    every: (_ms, t) => {
      tick = t;
      return () => {
        tick = null;
      };
    },
  };
  const toPage: ((event: { data: unknown }) => void)[] = [];
  const toWorker: ((event: { data: unknown }) => void)[] = [];
  serveAvr(
    { postMessage: (m) => toPage.forEach((l) => l({ data: m })), addEventListener: (_t, l) => toWorker.push(l) },
    clock,
    () => Promise.resolve(blink),
  );
  const worker = {
    postMessage: (m: string) => toWorker.forEach((l) => l({ data: m })),
    terminate: () => {},
    addEventListener: (type: "message" | "error", l: (event: { data: unknown }) => void) => {
      if (type === "message") toPage.push(l);
    },
  };
  // Slices every `gapMs` of wall time: 10 ms on an idle device; a busy one gets them late, and
  // a slice never runs more than 50 ms of simulated time.
  const advance = (ms: number) => {
    for (let t = 0; t < ms; t += gapMs) {
      now += gapMs;
      tick?.();
    }
  };
  return { worker, advance };
}

describe("avr8js in a worker, behind the emulator protocol", () => {
  it("loads the firmware, runs in real time and reports pins, serial and speed", async () => {
    const { worker, advance } = fakeWorker();
    const adapter = createWebSocketAdapter(() => workerSocket(worker));
    const speeds: number[] = [];
    adapter.onSpeed((r) => speeds.push(r));
    let text = "";
    adapter.onSerial((c) => {
      text += c.text;
    });
    await adapter.load({ kind: "firmware", board: "arduino-uno-r3", format: "hex", url: "UNO-01.hex" });
    expect(adapter.peripherals()).toEqual(AVR8JS_PERIPHERALS);
    advance(1200);
    expect(text).toContain("UNO-01 blink");
    expect(adapter.pins().get("PB5")?.kind).toBe("digital");
    expect(speeds.at(-1)).toBeCloseTo(1, 1);
    adapter.dispose();
  });

  it("says when the device cannot keep up", async () => {
    const { worker, advance } = fakeWorker(100);
    const adapter = createWebSocketAdapter(() => workerSocket(worker));
    await adapter.load({ kind: "firmware", board: "arduino-uno-r3", format: "hex", url: "UNO-01.hex" });
    advance(2500);
    expect(adapter.speed()).toBeCloseTo(0.5, 1);
  });
});

describe("the Arduino Uno R3 kit", () => {
  it("claims exactly what the avr8js tests prove", () => {
    const kit = JSON.parse(readFileSync(new URL("../../../../packs/boards/arduino-uno-r3/board.json", import.meta.url), "utf8")) as {
      emulator: { engine: string; peripherals: Record<string, string> };
    };
    expect(kit.emulator.engine).toBe("avr8js");
    expect(kit.emulator.peripherals).toEqual(AVR8JS_PERIPHERALS);
  });
});
