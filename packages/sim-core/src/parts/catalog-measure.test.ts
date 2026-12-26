import { describe, expect, it } from "vitest";
import { Ads1115, Bh1750, Ds3231, PowerMonitor, Sht31, Vl53l0x, sht31Crc } from "../sensors/measure.ts";
import { ntcOhms } from "./catalog-measure.ts";
import { bootPart } from "./catalog-testkit.ts";
import { DS18B20_ROM, oneWireCrc, scratchpad } from "./one-wire.ts";

// Línea P, P3, batch 1: the chips against their data sheets' own examples, and each part's Uno program
// (compiled by tools/parts/build.sh) against its simulated part, in avr8js.

const send = (d: { begin(w: boolean): unknown; write(b: number): void; end(): void }, ...bytes: number[]) => {
  d.begin(true);
  bytes.forEach((b) => d.write(b));
  d.end();
};
const take = (d: { begin(w: boolean): unknown; read(): number; end(): void }, n: number): number[] | null => {
  if (d.begin(false) === false) return null;
  const out = Array.from({ length: n }, () => d.read());
  d.end();
  return out;
};
const word = (b: number[] | null): number => ((b?.[0] ?? 0) << 8) | (b?.[1] ?? 0);

describe("the measuring chips, by their data sheets", () => {
  it("DS18B20: the temperatures of its table 2, and Maxim's CRC", () => {
    const raw = (c: number) => scratchpad(c, 0x4b, 0x46, 12).slice(0, 2).reverse();
    expect(raw(125)).toEqual([0x07, 0xd0]);
    expect(raw(85)).toEqual([0x05, 0x50]);
    expect(raw(25.0625)).toEqual([0x01, 0x91]);
    expect(raw(-0.5)).toEqual([0xff, 0xf8]);
    expect(raw(-55)).toEqual([0xfc, 0x90]);
    expect(oneWireCrc([0x02, 0x1c, 0xb8, 0x01, 0x00, 0x00, 0x00])).toBe(0xa2); // Maxim's application note 27
    expect(oneWireCrc(DS18B20_ROM)).toBe(0);
  });

  it("SHT31: its CRC example, a NACK while it measures, and the value after", () => {
    expect(sht31Crc(0xbe, 0xef)).toBe(0x92); // table 19
    let t = 0;
    const s = new Sht31(() => t);
    s.set(25, 50);
    send(s, 0x24, 0x00);
    t = 0.005;
    expect(take(s, 6)).toBeNull();
    expect(s.early).toBe(1);
    t = 0.016;
    const d = take(s, 6)!;
    expect(-45 + (175 * word(d)) / 65535).toBeCloseTo(25, 2);
    expect((100 * word(d.slice(3))) / 65535).toBeCloseTo(50, 2);
    expect(d[2]).toBe(sht31Crc(d[0]!, d[1]!));
  });

  it("BH1750: 1.2 counts a lux, after 120 ms; off, it keeps the last one", () => {
    let t = 0;
    const s = new Bh1750(() => t);
    s.set(28067);
    send(s, 0x20);
    t = 0.1;
    expect(word(take(s, 2))).toBe(0);
    t = 0.13;
    expect(word(take(s, 2)) / 1.2).toBeCloseTo(28067, -1);
    expect(s.powered).toBe(false); // one time: it goes back to sleep
    s.set(70000);
    send(s, 0x10);
    t = 0.3;
    expect(word(take(s, 2))).toBe(0xffff);
  });

  it("VL53L0X: its reference registers, 33 ms for each ranging, and nothing past 2 m", () => {
    let t = 0;
    const s = new Vl53l0x(() => t);
    const at = (reg: number, n = 1) => {
      send(s, reg);
      return take(s, n)!;
    };
    expect(at(0xc0, 3)).toEqual([0xee, 0xaa, 0x10]);
    s.set(1234);
    send(s, 0x00, 1);
    t = 0.02;
    expect(at(0x13)[0]! & 7).toBe(0);
    t = 0.034;
    expect(at(0x13)[0]! & 7).toBe(4);
    expect(word(at(0x1e, 2))).toBe(1234);
    expect((at(0x14)[0]! >> 3) & 15).toBe(11);
    s.set(2600);
    send(s, 0x00, 1);
    t = 0.07;
    expect(word(at(0x1e, 2))).toBe(8190);
    expect((at(0x14)[0]! >> 3) & 15).not.toBe(11);
  });

  it("ADS1115: codes of its table 7-3, at the end of its range, and its default Config", () => {
    let t = 0;
    const s = new Ads1115(() => t);
    const at = (reg: number) => {
      send(s, reg);
      return word(take(s, 2));
    };
    expect(at(1)).toBe(0x8583);
    s.set(0, 2.048);
    s.set(1, 9);
    send(s, 1, 0xc3, 0x83); // AIN0, ±4.096 V, one shot, 128 a second
    expect(at(1) & 0x8000).toBe(0);
    t = 0.008;
    expect(at(1) & 0x8000).toBe(0x8000);
    expect(at(0)).toBe(0x4000);
    send(s, 1, 0xd3, 0x83);
    t = 0.02;
    expect(at(0)).toBe(0x7fff);
    expect(s.clipped).toBe(true);
    send(s, 1, 0x83, 0x83); // AIN0 against AIN1: below zero
    t = 0.03;
    expect(at(0)).toBe(0x8000);
  });

  it("INA226: the worked example of its table 6-1; INA219: the same load with its own steps", () => {
    const s = PowerMonitor.ina226(0.002);
    s.set(11.98, 10);
    send(s, 5, 0x0a, 0x00);
    const at = (chip: PowerMonitor, reg: number) => {
      send(chip, reg);
      return word(take(chip, 2));
    };
    expect([at(s, 0), at(s, 1), at(s, 2), at(s, 3), at(s, 4)]).toEqual([0x4127, 0x1f40, 0x2570, 0x12b8, 0x2710]);
    expect([at(s, 0xfe), at(s, 0xff)]).toEqual([0x5449, 0x2260]);
    const n = PowerMonitor.ina219(0.1);
    n.set(12, 0.25);
    expect([at(n, 0), at(n, 4)]).toEqual([0x399f, 0]); // no calibration, no current
    send(n, 5, 0x10, 0x00);
    expect([at(n, 1) * 0.01, (at(n, 2) >> 3) * 0.004, at(n, 4) * 0.1, at(n, 3) * 2]).toEqual([25, 12, 250, 3000]);
    n.set(12, -0.25);
    expect(at(n, 4)).toBe(0x10000 - 2500);
    n.set(12, 4);
    expect(n.over).toBe(true);
    expect(at(n, 1)).toBe(32000);
  });

  it("DS3231: BCD, month ends and leap years, its quarter degrees, and the flag that says it stopped", () => {
    let t = 0;
    const s = new Ds3231(() => t);
    const at = (reg: number, n: number) => {
      send(s, reg);
      return take(s, n)!;
    };
    expect(s.stopped).toBe(true);
    send(s, 0x00, 0x58, 0x59, 0x23, 0x07, 0x28, 0x02, 0x28); // 28 Feb 2028, a leap year
    send(s, 0x0f, 0x00);
    t = 3;
    expect(at(0, 7)).toEqual([0x01, 0x00, 0x00, 0x03, 0x29, 0x02, 0x28]);
    expect(s.text).toBe("2028-02-29 00:00:01");
    s.setTemperature(-1.25);
    expect(at(0x11, 2)).toEqual([0xfe, 0xc0]);
    s.forget();
    expect(s.stopped).toBe(true);
  });

  it("NTC: the resistances its sheet tabulates", () => {
    expect(ntcOhms(25)).toBeCloseTo(10_000, -1);
    expect(ntcOhms(0) / 32_560).toBeCloseTo(1, 2);
    expect(ntcOhms(100) / 677).toBeCloseTo(1, 1);
  });
});

describe("the measuring parts on the Uno", () => {
  it("DS18B20: reads through its wire, below zero too, and says it when the resistor is missing", () => {
    const b = bootPart("ds18b20", { celsius: -12.25 });
    b.run(1300);
    expect(b.last()).toBe("temperatura: -12.25");
    b.dev.input({ pullup: 0 });
    b.run(1500);
    expect(b.last()).toContain("error: nadie contesta");
  });
  it("SHT31, BH1750 and VL53L0X print what the page sets", () => {
    const s = bootPart("sht31", { celsius: 31.4, rh: 62 });
    s.run(300);
    expect(s.last()).toBe("temperatura: 31.4 humedad: 62.0");
    const l = bootPart("bh1750", { lux: 420 });
    l.run(700);
    expect(l.last()).toBe("luz: 420 lx");
    const d = bootPart("vl53l0x", { mm: 735 });
    d.run(300);
    expect(d.last()).toBe("distancia: 735 mm");
    d.dev.input({ mm: 2500 });
    d.run(400);
    expect(d.last()).toBe("distancia: nada a la vista");
  });
  it("ADS1115: each input its own, and says when it is out of range", () => {
    const b = bootPart("ads1115", { a0: 1.234, a1: 4.6 });
    b.run(300);
    expect(b.text()).toMatch(/A0: 1\.23(39|40|41) V\r\nA1: 4\.0959 V \(fuera de rango\)/);
  });
  it("DS3231: sets the clock that had stopped, and goes on", () => {
    const b = bootPart("ds3231", { celsius: 19.75 });
    b.run(2300);
    expect(b.text()).toContain("lo pongo en hora");
    expect(b.last()).toMatch(/^2026-03-09 08:30:0[12] 19\.75 C$/);
  });
  it("INA219 and INA226: volts, milliamperes and milliwatts", () => {
    for (const id of ["ina219", "ina226"]) {
      const b = bootPart(id, { volts: 12, ma: 250 });
      b.run(300);
      expect(b.last(), id).toBe("tension: 12.00 V corriente: 250.0 mA potencia: 3000 mW");
    }
  });
  it("HX711: takes the plate off and weighs", () => {
    const b = bootPart("hx711", { grams: 0 });
    b.run(2200);
    expect(b.text()).toContain("tara lista");
    b.dev.input({ grams: 1250 });
    b.run(900);
    const grams = Number(/peso: (-?\d+\.\d) g/.exec(b.last())?.[1]);
    expect(Math.abs(grams - 1250)).toBeLessThan(1);
    expect(b.state()["asleep"]).toBe(false);
  });
  it("MAX6675: a quarter of a degree, and a loose wire", () => {
    const b = bootPart("max6675", { celsius: 231 });
    b.run(1200);
    expect(b.last()).toBe("temperatura: 231.00 C");
    b.dev.input({ open: 1 });
    b.run(1200);
    expect(b.last()).toBe("error: termopar abierto");
  });
  it("NTC and ACS712: through the Uno's ADC, with the error their formula and its steps leave", () => {
    const n = bootPart("ntc-10k", { celsius: 40 });
    n.run(300);
    expect(Math.abs(Number(/temperatura: (.+)$/.exec(n.last())?.[1]) - 40)).toBeLessThan(0.6);
    n.dev.input({ fault: 1 });
    n.run(600);
    expect(n.last()).toBe("error: NTC suelto");
    const a = bootPart("acs712-5a", { amps: 0 });
    a.run(300);
    a.dev.input({ amps: -2 });
    a.run(700);
    expect(Math.abs(Number(/corriente: (.+) A$/.exec(a.last())?.[1]) + 2)).toBeLessThan(0.03);
  });
});
