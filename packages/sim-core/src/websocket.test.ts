import { describe, expect, it } from "vitest";
import { ClientMessageSchema, PROTOCOL_VERSION } from "./protocol.ts";
import type { PinEvent, SerialChunk } from "./types.ts";
import { createWebSocketAdapter, type DisplayUpdate, type SocketLike, type SpiLogBatch } from "./websocket.ts";

/** A socket the test drives by hand: it records what the adapter sends. */
class FakeSocket implements SocketLike {
  readyState = 0;
  sent: unknown[] = [];
  closed = false;
  readonly #listeners = new Map<string, ((event: { data: unknown }) => void)[]>();
  addEventListener(type: string, listener: (event: { data: unknown }) => void) {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener]);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
  }
  fire(type: string, data?: unknown) {
    if (type === "open") this.readyState = 1;
    for (const l of this.#listeners.get(type) ?? []) l({ data });
  }
  server(message: object) {
    this.fire("message", JSON.stringify({ v: PROTOCOL_VERSION, ...message }));
  }
}

const program = { kind: "firmware", board: "nucleo-g474re", format: "elf", url: "/b/1.elf" } as const;

describe("WebSocket adapter", () => {
  it("queues messages until the socket opens, and every message fits the protocol", async () => {
    const socket = new FakeSocket();
    const sim = createWebSocketAdapter(() => socket);
    const loading = sim.load(program);
    sim.writeSerial("help\n");
    expect(socket.sent).toEqual([]);
    socket.fire("open");
    socket.server({ type: "ready", engine: "renode-stm32g474", peripherals: { usart2: "ok" } });
    await loading;
    sim.setInput("PC13", 0);
    sim.reset();
    expect(socket.sent.map((m) => (m as { type: string }).type)).toEqual(["load", "serial", "input", "reset"]);
    for (const m of socket.sent) expect(ClientMessageSchema.safeParse(m).success).toBe(true);
    expect(sim.status()).toEqual({ state: "running" });
    expect(sim.peripherals()).toEqual({ usart2: "ok" });
  });

  it("joins a port to another board after `load`, and splits what it hears to fit the runner (C3.2)", () => {
    const socket = new FakeSocket();
    const sim = createWebSocketAdapter(() => socket);
    sim.openUart("uart1", true);
    void sim.load(program);
    socket.fire("open");
    sim.uartReceive("uart1", Array.from({ length: 4096 }, () => 255));
    const types = socket.sent.map((m) => (m as { type: string }).type);
    expect(types).toEqual(["load", "uart-open", "uart-rx", "uart-rx", "uart-rx", "uart-rx"]);
    // apps/runner/firmlab_runner/emulate.py: MAX_CLIENT_MESSAGE.
    for (const m of socket.sent) expect(JSON.stringify(m).length).toBeLessThan(8 * 1024);
    // The runner's first message is `load`, or one of its EARLY_TYPES.
    expect(sim.status().state).not.toBe("error");
  });

  it("delivers serial output and pin changes from the emulator", async () => {
    const socket = new FakeSocket();
    const sim = createWebSocketAdapter(() => socket);
    const out: SerialChunk[] = [];
    const pins: PinEvent[] = [];
    sim.onSerial((c) => out.push(c));
    sim.onPin((e) => pins.push(e));
    const loading = sim.load(program);
    socket.fire("open");
    socket.server({ type: "ready", engine: "renode-stm32g474", peripherals: {} });
    await loading;
    socket.server({ type: "serial", data: "G474 spike: hello\n", at: 1.5 });
    socket.server({ type: "pin", pin: "PA5", state: { kind: "digital", level: 1 }, at: 8 });
    expect(out).toEqual([{ text: "G474 spike: hello\n", tone: "plain", at: 1.5 }]);
    expect(pins).toEqual([{ pin: "PA5", state: { kind: "digital", level: 1 }, at: 8 }]);
    expect(sim.pins().get("PA5")).toEqual({ kind: "digital", level: 1 });
  });

  it("decodes a display's rectangle and the SPI frames, and sends a part's input again on each load (Etapa 27.4)", async () => {
    const socket = new FakeSocket();
    const sim = createWebSocketAdapter(() => socket);
    const frames: DisplayUpdate[] = [];
    const spi: SpiLogBatch[] = [];
    sim.onDisplay((u) => frames.push(u));
    sim.onSpiLog((b) => spi.push(b));
    // Before any session: kept, and sent with the load.
    sim.deviceInput("rc522", { card: 1 });
    const loading = sim.load(program);
    socket.fire("open");
    expect(socket.sent).toContainEqual({ v: PROTOCOL_VERSION, type: "device-input", id: "rc522", values: { card: 1 } });
    socket.server({ type: "ready", engine: "qemu-esp32s3-edu", peripherals: { spi: "ok" } });
    await loading;
    // RGB565 big-endian: F800h is red, 001Fh blue.
    socket.server({ type: "display", id: "st7789", width: 320, height: 170, x: 4, y: 2, w: 2, h: 1, rgb565: btoa("\xf8\x00\x00\x1f") });
    socket.server({ type: "spi-log", entries: [{ at: 1, host: 2, cs: 10, id: "st7789", count: 3, out: [0x2a, 0, 0], in: [0, 0, 0] }], dropped: 4 });
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ id: "st7789", x: 4, y: 2, w: 2, h: 1 });
    expect(Array.from(frames[0]!.pixels)).toEqual([0xf800, 0x001f]);
    expect(spi).toEqual([{ entries: [{ at: 1, host: 2, cs: 10, id: "st7789", count: 3, out: [0x2a, 0, 0], in: [0, 0, 0] }], dropped: 4 }]);
    for (const m of socket.sent) expect(ClientMessageSchema.safeParse(m).success).toBe(true);
  });

  it("fails the load on a message outside the protocol, or a dropped connection", async () => {
    const socket = new FakeSocket();
    const sim = createWebSocketAdapter(() => socket);
    const loading = sim.load(program);
    socket.fire("open");
    socket.fire("message", JSON.stringify({ v: 99, type: "ready" }));
    await expect(loading).rejects.toThrow(/does not understand/);
    expect(sim.status().state).toBe("error");

    const second = new FakeSocket();
    const other = createWebSocketAdapter(() => second);
    const again = other.load(program);
    second.fire("error");
    await expect(again).rejects.toThrow(/failed/);
  });

  it("reports the firmware halting, and closes the socket on dispose", async () => {
    const socket = new FakeSocket();
    const sim = createWebSocketAdapter(() => socket);
    const loading = sim.load(program);
    socket.fire("open");
    socket.server({ type: "ready", engine: "qemu-esp32s3", peripherals: { rmt: "blocks" } });
    await loading;
    socket.server({ type: "status", state: "halted", reason: "RMT is not emulated" });
    expect(sim.status()).toEqual({ state: "halted", reason: "RMT is not emulated" });
    sim.dispose();
    expect(socket.closed).toBe(true);
  });

  // Línea T, T0.1 (D11): version 1 grows by types, and a page must outlive a newer server.
  it("skips and counts a message of a type it does not know; a known one badly formed still ends the session", async () => {
    const socket = new FakeSocket();
    const sim = createWebSocketAdapter(() => socket);
    const loading = sim.load(program);
    socket.fire("open");
    socket.server({ type: "from-the-future", pause: true });
    socket.server({ type: "ready", engine: "renode-stm32g474", peripherals: {} });
    await loading;
    socket.server({ type: "also-new", port: "usart2" });
    expect(sim.status()).toEqual({ state: "running" });
    expect(sim.skipped()).toBe(2);
    socket.server({ type: "pin", pin: "PA5", state: { kind: "digital", level: 1 }, at: 8 });
    expect(sim.pins().get("PA5")).toEqual({ kind: "digital", level: 1 });
    socket.server({ type: "pin", pin: "PA5", state: { kind: "digital", level: 2 }, at: 9 });
    expect(sim.status()).toMatchObject({ state: "error", reason: expect.stringMatching(/does not understand/) as string });
    expect(sim.skipped()).toBe(2);
  });

  it("an unknown type in another version, or with no type at all, is not skipped", async () => {
    for (const bad of ['{"v":2,"type":"new"}', '{"v":1}', '{"v":1,"type":7}', "[]", "null", "{"]) {
      const socket = new FakeSocket();
      const sim = createWebSocketAdapter(() => socket);
      const loading = sim.load(program);
      socket.fire("open");
      socket.fire("message", bad);
      await expect(loading, bad).rejects.toThrow(/does not understand/);
      expect(sim.skipped(), bad).toBe(0);
    }
  });

  it("announces its features in the load, and sends none when it has none (as 0.28 did)", () => {
    const sent = (features?: readonly string[]) => {
      const socket = new FakeSocket();
      void createWebSocketAdapter(() => socket, features).load(program);
      socket.fire("open");
      for (const m of socket.sent) expect(ClientMessageSchema.safeParse(m).success).toBe(true);
      return socket.sent.find((m) => (m as { type: string }).type === "load");
    };
    expect(sent(["caps", "uart"])).toMatchObject({ features: ["caps", "uart"] });
    expect(sent([])).toEqual({ v: PROTOCOL_VERSION, type: "load", board: program.board, format: program.format, url: program.url });
  });

  // Línea T, T0.1 (D12).
  it("after dispose() no listener hears anything, of any kind", async () => {
    const socket = new FakeSocket();
    const sim = createWebSocketAdapter(() => socket);
    const loading = sim.load(program);
    socket.fire("open");
    socket.server({ type: "ready", engine: "qemu-esp32s3-edu", peripherals: {} });
    await loading;
    const heard: string[] = [];
    const listen = () => {
      sim.onSerial(() => heard.push("serial"));
      sim.onPin(() => heard.push("pin"));
      sim.onStatus(() => heard.push("status"));
      sim.onSpeed(() => heard.push("speed"));
      sim.onI2cLog(() => heard.push("i2c-log"));
      sim.onPower(() => heard.push("power"));
      sim.onDevice(() => heard.push("device"));
      sim.onSpiLog(() => heard.push("spi-log"));
      sim.onDisplay(() => heard.push("display"));
    };
    const everything = () => {
      socket.server({ type: "serial", data: "x", at: 1 });
      socket.server({ type: "pin", pin: "48", state: { kind: "digital", level: 1 }, at: 1 });
      socket.server({ type: "speed", ratio: 1 });
      socket.server({ type: "i2c-log", entries: [] });
      socket.server({ type: "power", at: 1, parts: [] });
      socket.server({ type: "device", id: "k", state: {} });
      socket.server({ type: "spi-log", entries: [] });
      socket.server({ type: "display", id: "d", width: 1, height: 1, x: 0, y: 0, w: 1, h: 1, rgb565: btoa("\0\0") });
      socket.server({ type: "status", state: "halted" });
    };
    listen();
    everything();
    expect([...heard].sort()).toEqual(["device", "display", "i2c-log", "pin", "power", "serial", "speed", "spi-log", "status"]);
    heard.length = 0;
    sim.dispose();
    everything();
    expect(heard).toEqual([]);
    // Nor one added afterwards: the old socket has nothing to say to this session.
    listen();
    everything();
    socket.fire("close");
    expect(heard).toEqual([]);
    expect(sim.status()).toEqual({ state: "idle" });
  });
});
