import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createWebSocketAdapter } from "../websocket.ts";
import { AVR8JS_PERIPHERALS } from "./machine.ts";
import { type Clock, serveAvr } from "./worker.ts";
import { workerSocket } from "./worker-socket.ts";

const blink = readFileSync(new URL("../../fixtures/uno/UNO-01.hex", import.meta.url), "utf8");
const keypadHex = readFileSync(new URL("../../fixtures/parts/keypad-4x4.hex", import.meta.url), "utf8");
const twiMpu = readFileSync(new URL("../../fixtures/uno/TWI-MPU6050.hex", import.meta.url), "utf8");

/** A worker in the same thread, on a clock the test moves by hand. */
function fakeWorker(gapMs = 10, hex = blink) {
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
    () => Promise.resolve(hex),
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

describe("the protocol's i2c message (Etapa 14.6)", () => {
  it("puts an MPU-6050 on the Uno's bus and the slider's values reach the sketch", async () => {
    const { worker, advance } = fakeWorker(10, twiMpu);
    const adapter = createWebSocketAdapter(() => workerSocket(worker));
    let text = "";
    adapter.onSerial(({ text: t }) => {
      text += t;
    });
    adapter.setI2c("mpu6050", 0x68, { ax: 0.5, ay: -1, az: 1 });
    await adapter.load({ kind: "firmware", board: "arduino-uno-r3", format: "hex", url: "x.hex" });
    advance(300);
    expect(text).toContain("WHO_AM_I 0x68");
    expect(text).toContain("accel 8192 -16384 16384");
    adapter.setI2c("mpu6050", 0x68, { ax: 0, ay: 0, az: -1 });
    advance(200);
    expect(text).toContain("accel 0 0 -16384");
    adapter.dispose();
  });

  // Etapa 23.2: a part next to the CPU, over the protocol: the page adds it before the load and
  // sends its control; the worker answers its state.
  it("runs a keypad device: the page's key reaches the program, the state comes back", async () => {
    const { worker, advance } = fakeWorker(10, keypadHex);
    const adapter = createWebSocketAdapter(() => workerSocket(worker));
    const states: Record<string, unknown>[] = [];
    adapter.onDevice((e) => states.push({ id: e.id, ...e.state }));
    let text = "";
    adapter.onSerial((c) => {
      text += c.text;
    });
    adapter.addDevice("k", "keypad", { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PC0", C2: "PC1", C3: "PC2", C4: "PC3" });
    await adapter.load({ kind: "firmware", board: "arduino-uno-r3", format: "hex", url: "keypad.hex" });
    advance(100);
    adapter.deviceInput("k", { key: 14 }); // "#"
    advance(200);
    expect(text).toContain("tecla: #");
    expect(states.some((s) => s["pressed"] === "#" && s["scanning"] === true)).toBe(true);
  });

  // Línea T, T1.2.
  it("follows the page's pace: 0.1× runs a tenth, and a pause of 5 s leaves no jump", async () => {
    const { worker, advance } = fakeWorker();
    const adapter = createWebSocketAdapter(() => workerSocket(worker));
    let at = 0;
    adapter.onPower((p) => {
      at = p.at;
    });
    const speeds: number[] = [];
    adapter.onSpeed((r) => speeds.push(r));
    await adapter.load({ kind: "firmware", board: "arduino-uno-r3", format: "hex", url: "UNO-01.hex" });
    expect(adapter.capabilities()).toEqual({ pause: true, rate: { min: 0.1, max: 4 }, uartConfig: true });
    advance(1000);
    const start = at;
    expect(start).toBeCloseTo(1000, -2);
    adapter.setPace(0.1);
    advance(5000);
    expect((at - start) / 5000).toBeGreaterThan(0.09);
    expect((at - start) / 5000).toBeLessThan(0.11);
    expect(speeds.at(-1)).toBeCloseTo(0.1, 2);
    adapter.setPace(0);
    advance(10);
    const paused = at;
    advance(5000);
    expect(at - paused).toBeLessThan(5);
    adapter.setPace(1);
    advance(1000);
    expect(at - paused).toBeLessThan(1010);
    expect(at - paused).toBeGreaterThan(900);
    adapter.dispose();
  });

  // Línea T, T3.2.
  it("tells how the program set the port, at its real speed, before its first byte", async () => {
    const { worker, advance } = fakeWorker();
    const adapter = createWebSocketAdapter(() => workerSocket(worker));
    const seen: string[] = [];
    adapter.onUart((c) => seen.push(`${c.port} ${c.baud} ${c.dataBits}${c.parity[0]}${c.stopBits}`));
    adapter.onSerial(() => seen.push("text"));
    await adapter.load({ kind: "firmware", board: "arduino-uno-r3", format: "hex", url: "UNO-01.hex" });
    advance(300);
    // Serial.begin(115200): U2X0 = 1, UBRR0 = 16, so 16 MHz / (8 × 17) = 117 647 (+2.1 %).
    expect(seen.slice(0, 2)).toEqual(["usart0 117647 8n1", "text"]);
    expect(seen.filter((s) => s !== "text")).toHaveLength(1);
    expect(adapter.uarts().get("usart0")?.baud).toBe(117_647);
    adapter.dispose();
  });

  it("says what it can only to a page that announced it understands it", async () => {
    const { worker } = fakeWorker();
    const adapter = createWebSocketAdapter(() => workerSocket(worker), []);
    await adapter.load({ kind: "firmware", board: "arduino-uno-r3", format: "hex", url: "UNO-01.hex" });
    expect(adapter.capabilities()).toBeNull();
    expect(adapter.skipped()).toBe(0);
    adapter.dispose();
  });
});
