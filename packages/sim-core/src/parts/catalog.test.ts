import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import { Lcd1602 } from "../sensors/lcd1602.ts";
import { Bma530 } from "../sensors/models.ts";
import { Ssd1306 } from "../sensors/ssd1306.ts";
import { dht22Bytes, dht22Edges } from "./dht22.ts";
import { createDevice, type DeviceModel, type DeviceState } from "./index.ts";

// Línea P, P2: the catalogue's devices against the program each part's page runs, compiled for the
// Uno (packs/firmware/parts, FIXTURES=1 tools/parts/build.sh) and run in avr8js.

const PINS = JSON.parse(readFileSync(new URL("../../../../packs/firmware/parts/pins.json", import.meta.url), "utf8")) as Record<string, Record<string, Record<string, string>>>;
const hex = (id: string) => readFileSync(new URL(`../../fixtures/parts/${id}.hex`, import.meta.url), "utf8");

function boot(id: string, model: DeviceModel, input: Record<string, number> = {}, options: Record<string, number> = {}) {
  const serial: number[] = [];
  const machine = new AvrMachine(parseIntelHex(hex(id)), { serial: (b) => serial.push(b), pin: () => {} });
  const module = JSON.parse(readFileSync(new URL(`../../../../packs/components/${id}/module.json`, import.meta.url), "utf8")) as { simulation: { run?: { pins?: Record<string, string>; options?: Record<string, number> } } };
  const own = PINS["arduino-uno-r3"]?.[id] ?? {};
  const run = module.simulation.run;
  const named = Object.fromEntries(Object.entries(run?.pins ?? {}).map(([pin, signal]) => [pin, own[signal] ?? ""]));
  const dev = createDevice(model, { ...own, ...named }, machine.pinIo(), { ...run?.options, ...options });
  if (!dev) throw new Error(`${model}: no device`);
  dev.input(input);
  let state: DeviceState = {};
  return {
    dev,
    text: () => String.fromCharCode(...serial),
    lines: () => String.fromCharCode(...serial).split("\r\n").filter(Boolean),
    /** Runs `ms`, polling as the engine does (every 10 ms). */
    run: (ms: number): DeviceState => {
      for (let t = 0; t < ms; t += 10) {
        machine.run((CLOCK_HZ / 1000) * Math.min(10, ms - t));
        state = dev.poll() ?? state;
      }
      return state;
    },
  };
}

const bits = (px: string) => (x: number, y: number) => (Number.parseInt(px.slice((y * 16 + (x >> 3)) * 2, (y * 16 + (x >> 3)) * 2 + 2), 16) >> (7 - (x & 7))) & 1;

describe("DHT22", () => {
  it("sends the data sheet's example: 65.2 %RH and 35.1 °C, and -10.1 °C with its sign bit", () => {
    expect(dht22Bytes(35.1, 65.2)).toEqual([0x02, 0x8c, 0x01, 0x5f, 0xee]);
    expect(dht22Bytes(-10.1, 65.2).slice(2, 4)).toEqual([0x80, 0x65]);
    // 40 bits, two edges each, the two that answer and the two that let go
    expect(dht22Edges([0, 0, 0, 0, 0])).toHaveLength(84);
  });
  it("the Uno's program reads what the page sets, and only every 2 s", () => {
    const b = boot("dht22", "dht22", { celsius: 31.5, rh: 64 });
    b.run(2300);
    expect(b.text()).toContain("temperatura: 31.5 humedad: 64.0");
    b.dev.input({ celsius: -7.3, rh: 12 });
    const s = b.run(2300);
    expect(b.lines().at(-1)).toBe("temperatura: -7.3 humedad: 12.0");
    expect(s).toMatchObject({ reads: 2, early: 0, short: 0 });
    expect(b.text()).not.toContain("error");
  });
  it("asked too soon it repeats, and a short start pulse is not answered", () => {
    const watchers: ((l: 0 | 1 | null, c: number) => void)[] = [];
    let now = 0;
    const io = { hz: 1e6, now: () => now, level: () => null, drive: () => {}, at: () => {}, watch: (_: string, fn: (l: 0 | 1 | null, c: number) => void) => void watchers.push(fn) };
    const dev = createDevice("dht22", { DATA: "x" }, io);
    const ask = (at: number, us: number) => {
      now = at;
      watchers[0]?.(0, now);
      now = at + us;
      watchers[0]?.(null, now);
    };
    ask(3e6, 1200);
    ask(3.5e6, 1200);
    ask(4e6, 300);
    expect(dev?.poll()).toMatchObject({ reads: 2, early: 1, short: 1 });
  });
});

describe("SSD1306", () => {
  it("draws upright with A1 and C8, and stays dark without its charge pump", () => {
    const o = new Ssd1306();
    const command = (...b: number[]) => {
      o.begin(true);
      o.write(0x00);
      for (const x of b) o.write(x);
      o.end();
    };
    const data = (...b: number[]) => {
      o.begin(true);
      o.write(0x40);
      for (const x of b) o.write(x);
      o.end();
    };
    command(0x20, 0x00, 0xa1, 0xc8, 0xaf);
    data(0x01);
    expect(o.picture().every((b) => b === 0)).toBe(true);
    command(0x8d, 0x14);
    expect(o.picture()[0]).toBe(0x80);
    command(0xa7);
    expect(o.picture()[0]).toBe(0x7f);
    command(0xa6, 0xa0, 0xc0);
    expect(o.picture().at(-1)).toBe(0x01);
  });
  it("page addressing goes round its own page, and Co mixes a command with data", () => {
    const o = new Ssd1306();
    o.begin(true);
    for (const b of [0x80, 0xb2, 0x80, 0x0f, 0x80, 0x17, 0x40, 0xaa, 0xbb]) o.write(b);
    expect(o.memory[2 * 128 + 127]).toBe(0xaa);
    expect(o.memory[2 * 128]).toBe(0xbb);
  });
  it("the Uno's example draws its frame, its name and a wave", () => {
    const s = boot("ssd1306", "ssd1306").run(900);
    expect(s).toMatchObject({ on: true, noPump: false });
    const at = bits(String(s["px"]));
    expect([at(0, 0), at(127, 0), at(0, 63), at(127, 63), at(64, 0), at(3, 3)]).toEqual([1, 1, 1, 1, 1, 0]);
    // the F: its post is lit from top to bottom, and nothing is under its arms on the right
    expect([at(22, 8), at(22, 21), at(28, 8), at(30, 20)]).toEqual([1, 1, 1, 0]);
    let wave = 0;
    for (let x = 4; x < 124; x++) for (let y = 29; y < 56; y++) wave += at(x, y);
    expect(wave).toBe(120);
  });
});

describe("16×2 LCD over a PCF8574", () => {
  it("the Uno's example writes its two lines", () => {
    const s = boot("lcd-16x2-i2c", "lcd-i2c").run(2500);
    expect(s).toMatchObject({ line1: "FirmLab         ", light: true });
    expect(String(s["line2"])).toMatch(/^van {6}[12] s {4}$/);
  });
  it("shifts, and goes from the end of line 1 to line 2", () => {
    const l = new Lcd1602();
    const nibble = (n: number, rs: number) => {
      l.write((n << 4) | 4 | 8 | rs);
      l.write((n << 4) | 8 | rs);
    };
    const send = (b: number, rs = 0) => {
      nibble(b >> 4, rs);
      nibble(b & 15, rs);
    };
    nibble(2, 0);
    for (const c of [0x28, 0x0c, 0x06, 0x80 | 39]) send(c);
    send(0x41, 1);
    send(0x42, 1);
    expect(l.text(1)[0]).toBe("B");
    send(0x1c);
    expect(l.text(0)[0]).toBe("A");
    send(0x08);
    expect(l.text(0)).toBe(" ".repeat(16));
  });
});

describe("the other parts of P2 on the Uno", () => {
  it("BMA530: identity, health, and the range scales the counts", () => {
    const b = boot("bma530", "bma530", { ax: 0.5, ay: -1, az: 1.25 });
    expect(b.run(400)).toMatchObject({ range: 4 });
    expect(b.text()).toContain("id: 0xC2 bien");
    expect(b.lines().at(-1)).toBe("g: 0.50, -1.00, 1.25");
    const chip = new Bma530();
    expect(chip.rangeG).toBe(8);
  });
  it("TMP102 and PCA9685", () => {
    const t = boot("tmp102", "tmp102", { celsius: -12.5 });
    t.run(300);
    expect(t.lines().at(-1)).toBe("temperatura: -12.50");
    const s = boot("pca9685", "pca9685").run(300);
    expect(s).toMatchObject({ awake: true, refused: 0 });
    expect(Number(s["hz"])).toBeCloseTo(50, 0);
    expect(Math.abs(Number(s["us0"]) - 1000)).toBeLessThan(5);
    expect(Math.abs(Number(s["us1"]) - 2000)).toBeLessThan(5);
  });
  it("AS5600: the angle follows the shaft, and without a magnet the program says so", () => {
    const b = boot("as5600", "as5600", { rpm: 60 });
    const s = b.run(2650);
    expect(b.lines().at(-1)).toMatch(/vueltas: 2$/);
    expect(Number(s["turns"])).toBeCloseTo(2.65, 1);
    b.dev.input({ magnet: 0 });
    b.run(300);
    expect(b.lines().at(-1)).toContain("sin iman");
  });
  it("encoder motor: the program's rpm is the shaft's", () => {
    const b = boot("encoder-motor", "encoder-motor");
    const s = b.run(1400);
    const rpm = Number(/rpm: (-?\d+)/.exec(b.lines().at(-1) ?? "")?.[1]);
    expect(Math.abs(rpm - Number(s["rpm"]))).toBeLessThanOrEqual(3);
    b.run(4500);
    expect(Number(/rpm: (-?\d+)/.exec(b.lines().at(-1) ?? "")?.[1])).toBeLessThan(-100);
  });
  it("NEMA 17: one turn each way without losing steps", () => {
    const b = boot("stepper-nema17", "step-dir");
    expect(b.run(800)).toMatchObject({ position: 3200, asked: 3200, lost: 0, short: 0 });
    expect(b.run(1000)).toMatchObject({ position: 0, lost: 0 });
  });
  it("ESC: it arms at the minimum and then turns", () => {
    const b = boot("esc-brushless", "esc");
    expect(b.run(2500)).toMatchObject({ phase: "ready", rpm: 0 });
    const s = b.run(2000);
    expect(s).toMatchObject({ phase: "spinning" });
    expect(Number(s["rpm"])).toBeGreaterThan(400);
  });
  it("MOSFET: the load works, and without its diode the coil spikes", () => {
    const b = boot("mosfet", "mosfet-load");
    expect(b.run(3900)).toMatchObject({ pulled: true, spikes: 0 });
    b.dev.input({ diode: 0 });
    expect(Number(b.run(1500)["spikes"])).toBeGreaterThan(0);
  });
  it("bus servo: it goes and says where it is; two with one ID collide", () => {
    const b = boot("bus-servo", "bus-servos");
    b.run(1300);
    expect(b.lines().at(-1)).toBe("pedido: 88.0 esta en: 88.0");
    b.dev.input({ sameId: 1 });
    expect(Number(b.run(1300)["collisions"])).toBeGreaterThan(0);
    expect(b.text()).toContain("error: el servo 1 no contesta");
  });
});
