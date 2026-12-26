import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDevice, type DeviceModel, type DeviceState, type PinDevice } from "../parts/devices.ts";
import { Rc522 } from "../spi/rc522.ts";
import { parseIntelHex } from "./hex.ts";
import { AvrMachine, CLOCK_HZ } from "./machine.ts";

// Línea P, P7.2: the Arduino libraries of the compile image (infra/docker/arduino-libs/libs.json), as their
// authors wrote them, against the parts' models: tools/arduino-libs/build.sh compiles each program.

interface Lock {
  libraries: { name: string; version: string; license: string; headers: string[]; needs: string[]; url: string; sha256: string }[];
}
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const lock = JSON.parse(read("../../../../infra/docker/arduino-libs/libs.json")) as Lock;

function boot(id: string) {
  const out: number[] = [];
  const machine = new AvrMachine(parseIntelHex(read(`../../fixtures/libs/${id}.hex`)), { serial: (b) => out.push(b), pin: () => {} });
  const devices: PinDevice[] = [];
  let shown: DeviceState = {};
  return {
    machine,
    shown: () => shown,
    part(model: DeviceModel, pins: Record<string, string>, options: Record<string, number> = {}): PinDevice {
      const d = createDevice(model, pins, machine.pinIo(), options);
      if (!d) throw new Error(model);
      devices.push(d);
      return d;
    },
    run(ms: number): string[] {
      for (let t = 0; t < ms; t += 10) {
        machine.run((CLOCK_HZ / 1000) * 10);
        for (const d of devices) shown = d.poll() ?? shown;
      }
      return String.fromCharCode(...out).split("\r\n").slice(0, -1);
    },
  };
}

describe("the fixed list of Arduino libraries", () => {
  it("names each one with its version, its sum, a licence that lets it be used, and what it needs", () => {
    const names = lock.libraries.map((l) => l.name);
    expect(new Set(names).size).toBe(names.length);
    for (const l of lock.libraries) {
      expect(l.url, l.name).toMatch(/^https:\/\/downloads\.arduino\.cc\/libraries\/.+\.zip$/);
      expect(l.url, l.name).toContain(`-${l.version}.zip`);
      expect(l.sha256, l.name).toMatch(/^[0-9a-f]{64}$/);
      expect(["MIT", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "Unlicense"], l.name).toContain(l.license);
      for (const n of l.needs) expect(names, l.name).toContain(n);
    }
  });
});

// The BME280's library is only compiled: that model has its number and no measurement (sensors/models.ts).
describe("the libraries against the parts' models (avr8js)", () => {
  it("Adafruit SSD1306 and GFX draw a rectangle", () => {
    const b = boot("ssd1306");
    b.part("ssd1306", {}, { address: 0x3c });
    expect(b.run(1500)).toEqual(["dibujado"]);
    const row = (y: number) => String(b.shown()["px"]).slice(y * 32, y * 32 + 32);
    expect([row(15), row(16), row(23), row(24)]).toEqual(["0".repeat(32), `00ffffffff${"0".repeat(22)}`, `00ffffffff${"0".repeat(22)}`, "0".repeat(32)]);
  });
  it("DHT sensor library reads the DHT22", () => {
    const b = boot("dht");
    b.part("dht22", { DATA: "PD2" }).input({ celsius: 21.5, rh: 48 });
    expect(b.run(4500)).toEqual(["21.5 48.0", "21.5 48.0"]);
  });
  it("DallasTemperature finds and reads the DS18B20", () => {
    const b = boot("ds18b20");
    b.part("ds18b20", { DQ: "PD2" }).input({ celsius: 23.25 });
    const lines = b.run(2500);
    expect(lines[0]).toBe("sensores: 1");
    expect(lines.at(-1)).toBe("23.25");
  });
  it("RTClib sets the DS3231 and sees the day change", () => {
    const b = boot("rtc");
    b.part("ds3231", {});
    expect(b.run(3500).at(-1)).toMatch(/^2027-03-01 00:00:0[01]$/);
  });
  it("MFRC522 reads a card's number over SPI", () => {
    const b = boot("mfrc522");
    const reader = new Rc522();
    b.machine.pinIo().spi?.({ cs: "PB2", device: reader });
    reader.input({ card: 0 });
    const lines = b.run(1500);
    expect(lines[0]).toMatch(/^version 9[12]$/);
    expect(lines[1]).toMatch(/^tarjeta F0 /);
  });
  it("ArduinoJson and Bounce2 count a press once, however it bounces", () => {
    const b = boot("json-bounce");
    const io = b.machine.pinIo();
    b.run(100);
    for (const level of [0, 1, 0, 1, 0] as const) {
      io.drive("PD2", level);
      b.machine.run(CLOCK_HZ / 1000);
    }
    expect(b.run(100)).toEqual(['{"boton":2,"veces":1}']);
  });
});
