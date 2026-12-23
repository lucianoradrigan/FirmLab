import { describe, expect, it } from "vitest";
import { openedBaud, SerialMonitor } from "./serial-monitor";

const uno = (baud: number, parity: "none" | "even" = "none") => ({ port: "usart0", baud, dataBits: 8, parity, stopBits: 1 as const, at: 0 });

describe("the serial monitor's speed", () => {
  it("reads the speed a program opens, not one in a comment", () => {
    expect(openedBaud(["// Serial.begin(9600)\nvoid setup() { /* Serial.begin(300); */ Serial.begin( 57600 ); }"])).toBe(57600);
    expect(openedBaud(["int main() {}"])).toBeNull();
  });

  it("changes nothing with the same speed, real 117 647 included, nor before the port is known", () => {
    const m = new SerialMonitor(115200);
    expect(m.hear("Año 2026 ✓\r\n")).toBe("Año 2026 ✓\r\n");
    m.configured(uno(117_647));
    expect(m.snapshot().mismatch).toBe(false);
    expect(m.hear("Año 2026 ✓\r\n")).toBe("Año 2026 ✓\r\n");
    expect(m.say("hola\n")).toBe("hola\n");
  });

  it("9600 against 115200 is garbage both ways, counted, and the same every time", () => {
    const run = () => {
      const m = new SerialMonitor(115200);
      m.configured(uno(9600));
      return { text: m.hear("Encendido\r\n"), said: m.say("Encendido\n"), state: m.snapshot() };
    };
    const { text, said, state } = run();
    expect(state.mismatch).toBe(true);
    expect(text).not.toContain("Encendido");
    expect(text).toContain("\ufffd");
    expect(said).not.toContain("Encendido");
    expect(state.counts.framing).toBeGreaterThan(0);
    expect(run().text).toBe(text);
  });

  it("the same speed with another parity is not the same line", () => {
    const m = new SerialMonitor(9600);
    m.configured(uno(9600, "even"));
    expect(m.snapshot().mismatch).toBe(true);
    m.choose({ parity: "even" });
    expect(m.hear("hola")).toBe("hola");
  });

  it("follows the lab's speed until the student chooses", () => {
    const m = new SerialMonitor(9600);
    m.preset(115200);
    expect(m.snapshot().monitor.baud).toBe(115200);
    m.choose({ baud: 300 });
    m.preset(9600);
    expect(m.snapshot().monitor.baud).toBe(300);
    m.configured(uno(9600));
    m.begin();
    expect(m.snapshot()).toMatchObject({ board: null, mismatch: false });
  });
});
