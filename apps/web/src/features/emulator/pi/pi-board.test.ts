import { describe, expect, it } from "vitest";
import { PiBoard, type PiPinReport } from "./pi-board";

const board = () => {
  const pins: [string, PiPinReport][] = [];
  return { pi: new PiBoard({ pin: (name, state) => pins.push([name, state]) }), pins };
};

describe("the Pi's pin bridge (Etapa 14.3)", () => {
  it("reports outputs as digital levels or PWM", () => {
    const { pi, pins } = board();
    pi.pin("GPIO17", "digital", 1, 0);
    pi.pin("GPIO18", "pwm", 0.25, 100);
    expect(pins).toEqual([
      ["GPIO17", { kind: "digital", level: 1 }],
      ["GPIO18", { kind: "pwm", hz: 100, duty: 0.25 }],
    ]);
  });

  it("queues the page's buttons in order until Python takes them", () => {
    const { pi } = board();
    pi.setInput("GPIO2", 0);
    pi.setInput("GPIO2", 1);
    pi.setInput("nonsense", 1);
    expect(pi.inputs()).toEqual([
      ["GPIO2", 0],
      ["GPIO2", 1],
    ]);
    expect(pi.inputs()).toEqual([]);
  });

  it("reads the TMP102 the way RPI-23 does: pointer write, repeated start, two bytes", () => {
    const { pi } = board();
    expect(pi.i2c(0x48, [0x00], 2)).toBeNull();
    pi.setI2c("tmp102", 0x48, { celsius: 21.5 });
    const reply = pi.i2c(0x48, [0x00], 2) ?? [];
    expect((((reply[0] ?? 0) << 8) | (reply[1] ?? 0)) >> 4).toBe(21.5 / 0.0625);
  });

  it("answers RPI-22's MCP3008 frame on SPI0 CE0 with the slider's voltage", () => {
    const { pi } = board();
    pi.setInput("CH0", 1.65);
    const rx = pi.spi(0, 0, [1, 0x80, 0]);
    expect((((rx[1] ?? 0) & 3) << 8) | (rx[2] ?? 0)).toBe(512);
    expect(pi.spi(0, 1, [1, 0x80, 0])).toEqual([0, 0, 0]);
  });

  it("hands typed lines to sys.stdin one at a time", () => {
    const { pi } = board();
    expect(pi.readLine()).toBeNull();
    pi.typed('{"a":1}\n');
    expect(pi.readLine()).toBe('{"a":1}\n');
  });
});
