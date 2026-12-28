import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import { chargeStep, INR18650P28A, runCharge, bq25895 as spec25895, startCharge, tsPercent } from "../power/index.ts";
import { Bq25887 } from "../sensors/bq25887.ts";
import { Bq25895 } from "../sensors/bq25895.ts";
import { Bq76920 } from "../sensors/bq76920.ts";
import { Max17048 } from "../sensors/max17048.ts";
import { FACTORY_PROFILES, pdoOf, pdoWord, Stusb4500 } from "../sensors/stusb4500.ts";
import type { RegisterDevice } from "../sensors/i2c.ts";
import { PD_CHARGERS } from "./catalog-power.ts";
import { createDevice, type DeviceModel, type DeviceState } from "./index.ts";

// Línea P, P5: the power chips by their registers, and the programs of their pages, compiled for the
// Uno and run against them.

const write = (d: RegisterDevice, reg: number, ...bytes: number[]) => {
  d.begin(true);
  d.write(reg);
  for (const b of bytes) d.write(b);
  d.end();
};
const word = (d: RegisterDevice, reg: number) => (d.peek(reg) << 8) | d.peek(reg + 1);

describe("the chargers' thermistor", () => {
  it("leaves on TS the thresholds of the BQ25887's sheet at 0, 10, 45 and 60 °C (1 %)", () => {
    for (const [c, pct] of [[0, 73.25], [10, 68.25], [45, 44.75], [60, 34.375]] as const) expect(Math.abs(tsPercent(c) - pct), `${c} °C`).toBeLessThan(1);
  });
});

describe("MAX17048", () => {
  it("gives volts, charge and rate in its units, and its figures cannot be written", () => {
    const g = new Max17048();
    g.setCell(3.7, 55, -12);
    expect(word(g, 0x02) * Max17048.LSB_V).toBeCloseTo(3.7, 3);
    expect(word(g, 0x04) / 256).toBeCloseTo(55, 2);
    expect(((word(g, 0x16) << 16) >> 16) * Max17048.LSB_RATE).toBeCloseTo(-12, 0);
    write(g, 0x04, 0, 0);
    expect(word(g, 0x04) / 256).toBeCloseTo(55, 2);
    expect(word(g, 0x0c)).toBe(0x971c);
  });
  it("raises its alert only as the charge falls past ATHD, until it is cleared", () => {
    const g = new Max17048();
    expect(g.empty).toBe(4);
    write(g, 0x0c, 0x97, 32 - 10);
    g.setCell(3.6, 11, -20);
    expect(g.alert).toBe(false);
    g.setCell(3.6, 9.9, -20);
    expect(g.alert).toBe(true);
    expect(word(g, 0x1a) & 0x1000).toBe(0x1000);
    write(g, 0x0c, 0x97, 32 - 10);
    g.setCell(3.6, 9, -20);
    expect(g.alert).toBe(false);
  });
});

describe("BQ25895", () => {
  it("starts with the sheet's settings, and takes the program's", () => {
    const c = new Bq25895();
    expect(c.settings).toMatchObject({ enabled: true, hiZ: false });
    expect(c.settings.fastA).toBeCloseTo(2.048, 9);
    expect(c.settings.fullV).toBeCloseTo(4.208, 9);
    expect(c.settings.termA).toBeCloseTo(0.256, 9);
    expect(c.settings.inputA).toBeCloseTo(0.5, 9);
    write(c, 0x04, 1600 / 64);
    expect(c.settings.fastA).toBeCloseTo(1.6, 9);
  });
  it("its watchdog takes the settings back after 40 s, and keeps them if the program answers", () => {
    const c = new Bq25895();
    write(c, 0x04, 12);
    for (let i = 0; i < 39; i++) c.step(1, { volts: 5, amps: 3 }, 25);
    expect(c.settings.fastA).toBeCloseTo(0.768, 9);
    write(c, 0x03, 0x5a);
    for (let i = 0; i < 39; i++) c.step(1, { volts: 5, amps: 3 }, 25);
    expect(c.settings.fastA).toBeCloseTo(0.768, 9);
    for (let i = 0; i < 3; i++) c.step(1, { volts: 5, amps: 3 }, 25);
    expect(c.settings.fastA).toBeCloseTo(2.048, 9);
    expect(c.peek(0x0c) & 0x80).toBe(0x80);
  });
  it("does not charge a cell below 0 °C nor above 45 °C, and says why", () => {
    for (const [tempC, fault] of [[-5, 1], [50, 2]] as const) {
      const c = new Bq25895();
      c.setCell({ tempC });
      c.step(1, { volts: 5, amps: 3 }, tempC);
      expect(c.amps, `${tempC} °C`).toBe(0);
      expect(c.peek(0x0c) & 7, `${tempC} °C`).toBe(fault);
    }
  });
  it("fills the cell as the power section's curve does, and never past its voltage", () => {
    const c = new Bq25895(0.2);
    write(c, 0x07, 0x8d);
    write(c, 0x00, 0x3f);
    let s = 0;
    let most = 0;
    while (c.state.stage !== "done" && s < 5 * 3600) {
      c.step(5, { volts: 9, amps: 3 }, 25);
      most = Math.max(most, c.volts);
      s += 5;
    }
    const run = runCharge({ cell: INR18650P28A, start: { soc: 0.2, tempC: 25 }, charger: { ...spec25895(2.048), preA: 0.128 }, input: { volts: 9, amps: 3 }, ambient: 25 });
    expect(Math.abs(s - (run.doneS ?? 0))).toBeLessThan(60);
    expect(most).toBeLessThanOrEqual(4.2081);
    expect(c.peek(0x0b) >> 3 & 3).toBe(3);
  });
});

describe("BQ25887", () => {
  it("fills both cells without passing either, and drains only the fuller one while it does", () => {
    const c = new Bq25887([0.62, 0.45]);
    write(c, 0x05, 0x8d);
    write(c, 0x15, 0x80);
    let most = 0;
    let top = 0;
    let bottom = 0;
    for (let s = 0; s < 6 * 3600 && !c.state.done; s += 5) {
      c.step(5, { volts: 5, amps: 3 }, 25);
      most = Math.max(most, ...c.cellVolts);
      if (c.draining[0]) top++;
      if (c.draining[1]) bottom++;
    }
    expect(c.state.done).toBe(true);
    expect(most).toBeLessThanOrEqual(4.2001);
    expect(top).toBeGreaterThan(10);
    expect(bottom).toBe(0);
    expect(word(c, 0x1f) / 1000).toBeCloseTo(c.cellVolts[0], 2);
    expect(word(c, 0x1d)).toBe(Math.round((c.cellVolts[0] + c.cellVolts[1]) * 1000));
    expect(c.peek(0x0b) & 7).toBe(6);
  });
  it("as it comes, a fifth of the current when cool and 4.0 V a cell when warm (table 16, p. 41)", () => {
    const at = (tempC: number, soc: number, reg08?: number) => {
      const c = new Bq25887();
      write(c, 0x05, 0x8d);
      if (reg08 !== undefined) write(c, 0x08, reg08);
      c.setCells([{ soc, tempC }, { soc, tempC }]);
      c.step(5, { volts: 5, amps: 3 }, tempC);
      return c;
    };
    const full = at(25, 0.3).amps;
    expect(full).toBeCloseTo(1.5, 6);
    expect(at(5, 0.3).amps).toBeCloseTo(0.3, 6);
    expect(at(5, 0.3, 0x0e).amps).toBeCloseTo(0.6, 6);
    expect(at(5, 0.3, 0x0c).on).toBe(false);
    expect(Math.max(...at(50, 0.75).cellVolts)).toBeLessThanOrEqual(4.0001);
    expect(at(50, 0.3, 0x05).on).toBe(false);
    expect(at(65, 0.3).on).toBe(false);
  });
  it("does not start without its input nor below 0 °C", () => {
    const c = new Bq25887();
    c.step(5, null, 25);
    expect([c.on, c.amps]).toEqual([false, 0]);
    c.setCells([{ soc: 0.4, tempC: -3 }, { soc: 0.4, tempC: -3 }]);
    c.step(5, { volts: 5, amps: 3 }, -3);
    expect(c.on).toBe(false);
    expect(c.peek(0x0d)).toBe(5);
  });
});

describe("BQ76920", () => {
  const read = (c: Bq76920, reg: number) => (word(c, reg) * (365 + (((c.peek(0x50) & 0x0c) << 1) | (c.peek(0x59) >> 5)))) / 1e6 + ((c.peek(0x51) << 24) >> 24) / 1000;
  it("its counts with its own gain and offset give back the volts (1 mV), at VC1, VC2 and VC5", () => {
    const c = new Bq76920();
    write(c, 0x04, 0x10);
    c.step([3.61, 3.72, 4.05], 0.25);
    expect([0x0c, 0x0e, 0x14].map((r) => Math.round(read(c, r) * 1000))).toEqual([3610, 3720, 4050]);
    expect(word(c, 0x10)).toBe(0);
  });
  it("cuts the charge past its limit, and does not close it until the fault is cleared", () => {
    const c = new Bq76920();
    write(c, 0x04, 0x10);
    write(c, 0x05, 3);
    expect(c.overV).toBeGreaterThan(4);
    for (let i = 0; i < 20; i++) c.step([3.7, 3.7, c.overV + 0.02], 0.1);
    expect([c.chargeOn, c.dischargeOn, c.peek(0) & 4]).toEqual([false, true, 4]);
    write(c, 0x05, 3);
    expect(c.chargeOn).toBe(false);
    c.step([3.7, 3.7, 4.0], 0.1);
    write(c, 0x00, 0x04);
    write(c, 0x05, 3);
    expect([c.chargeOn, c.peek(0) & 4]).toEqual([true, 0]);
    for (let i = 0; i < 20; i++) c.step([2.0, 3.7, 3.7], 0.1);
    expect([c.chargeOn, c.dischargeOn]).toEqual([true, false]);
  });
});

describe("STUSB4500", () => {
  it("a profile's word goes both ways", () => {
    expect(pdoWord({ volts: 9, amps: 2 })).toBe((180 << 10) | 200);
    expect(pdoOf(pdoWord({ volts: 15, amps: 1.5 })).volts).toBeCloseTo(15, 9);
    expect(FACTORY_PROFILES[0]!.volts).toBe(5);
  });
  it("takes the highest profile the charger has with enough current, or stays at 5 V", () => {
    const given = (at: number) => {
      const c = new Stusb4500();
      c.plug(PD_CHARGERS[at]!);
      return [c.profile, c.given?.volts ?? 0];
    };
    expect([0, 1, 2, 3, 4].map(given)).toEqual([[0, 0], [0, 5], [1, 5], [3, 20], [3, 20]]);
  });
});

describe("the power parts on the Uno", () => {
  const PINS = JSON.parse(readFileSync(new URL("../../../../packs/firmware/parts/pins.json", import.meta.url), "utf8")) as Record<string, Record<string, Record<string, string>>>;
  function boot(id: string, input: Record<string, number> = {}) {
    const serial: number[] = [];
    const machine = new AvrMachine(parseIntelHex(readFileSync(new URL(`../../fixtures/parts/${id}.hex`, import.meta.url), "utf8")), { serial: (b) => serial.push(b), pin: () => {} });
    const { run } = (JSON.parse(readFileSync(new URL(`../../../../packs/components/${id}/module.json`, import.meta.url), "utf8")) as { simulation: { run: { device: DeviceModel; pins?: Record<string, string>; options?: Record<string, number>; controls: { id: string; value: number }[] } } }).simulation;
    const own = PINS["arduino-uno-r3"]![id]!;
    // While the program hangs, only the part's time goes on.
    const io = machine.pinIo();
    let hungS = 0;
    const clock = Object.create(io, { now: { value: () => io.now() + hungS * io.hz } }) as typeof io;
    const dev = createDevice(run.device, { ...own, ...Object.fromEntries(Object.entries(run.pins ?? {}).map(([pin, signal]) => [pin, own[signal] ?? ""])) }, clock, { ...run.options, ...Object.fromEntries(run.controls.map((c) => [c.id, c.value])), ...input });
    if (!dev) throw new Error(`${id}: no device`);
    let state: DeviceState = {};
    return {
      dev,
      text: () => String.fromCharCode(...serial),
      last: () => String.fromCharCode(...serial).split("\r\n").filter(Boolean).at(-1) ?? "",
      /** `s` seconds with the program stopped where it is; the most amps in them. */
      hang: (s: number): number => {
        let most = 0;
        for (let i = 0; i < s * 10; i++) {
          hungS += 0.1;
          state = dev.poll() ?? state;
          most = Math.max(most, Number(state["amps"] ?? 0));
        }
        return most;
      },
      run: (ms: number, step = 10): DeviceState => {
        for (let t = 0; t < ms; t += step) {
          machine.run((CLOCK_HZ / 1000) * step);
          state = dev.poll() ?? state;
        }
        return state;
      },
    };
  }
  it("MCP73831 and its STAT: charging, and later done", () => {
    const b = boot("mcp73831");
    // set for 0.5 A, it holds itself back as its curve says (figure 2-10): 230 °C/W on the smaller package
    const hot = b.run(500);
    expect(hot).toMatchObject({ stage: "current" });
    expect(Number(hot["amps"])).toBeLessThan(0.35);
    expect(Number(hot["junctionC"])).toBeGreaterThan(90);
    expect(Number(hot["junctionC"])).toBeLessThan(115);
    expect(b.last()).toBe("cargando");
    b.dev.input({ soc: 100 });
    b.run(4000);
    expect(b.last()).toMatch(/^completa, o sin celda tras \d+ s$/);
    expect(b.run(100)).toMatchObject({ stage: "done", amps: 0 });
  });
  it("TP4056 and BQ24074: each state with its two pins", () => {
    const t = boot("tp4056");
    t.run(500);
    expect(t.last()).toBe("cargando");
    t.dev.input({ supply: 0 });
    t.run(300);
    expect(t.last()).toContain("sin entrada");
    const q = boot("bq24074");
    q.run(500);
    expect(q.last()).toBe("cargando");
    q.dev.input({ supply: 0 });
    q.run(300);
    expect(q.last()).toContain("sin entrada");
    q.dev.input({ supply: 1, soc: 100 });
    q.run(1500);
    expect(q.last()).toBe("completa");
  });
  it("a cell below 0 %: precharge at a tenth", () => {
    const s = boot("mcp73831", { soc: -5 }).run(100);
    expect(s).toMatchObject({ stage: "precharge", amps: 0.05 });
  });
  it("BQ25895: 768 mA at any temperature, only once its limits are written and read back", () => {
    const b = boot("bq25895");
    const s = b.run(2300);
    expect(b.text()).toMatch(/todavia sin celda: espera el aviso para conectarla\r\nsolo USB de 5 V; para 9 V, el circuito de carga rapida\r\ncargador: listo\r\n/);
    expect(s["amps"]).toBeLessThanOrEqual(0.81);
    expect(b.last()).toMatch(/^carga rapida: celda \d\.\d\d V, [56]\d0 mA$/);
    b.dev.input({ supply: 3 }); // 9 V: here its own limit is what holds it
    for (const celsius of [25, 5]) {
      b.dev.input({ celsius });
      expect(b.run(2300)["amps"], `${celsius} °C`).toBeCloseTo(0.77, 2);
    }
    expect(b.last()).toContain(", fria");
    b.dev.input({ celsius: -10 });
    expect(b.run(2300)).toMatchObject({ stage: "cold", amps: 0 });
    expect(b.last()).toContain("falla 0x1");
  });
  it("BQ25895: hung at any moment, at 9 V and 5 °C, it never passes 0.81 A once it said the cell may go in", { timeout: 60_000 }, () => {
    // The program stops where it is and the chip goes on without it for a minute, past the 40 s of its own watchdog.
    const frozen = (ms: number) => {
      const b = boot("bq25895", { supply: 3, celsius: 5 });
      while (!b.text().includes("todavia sin")) b.run(0.1, 0.1);
      b.run(ms, 0.1);
      return { ready: b.text().includes("cargador: listo\r\n"), most: b.hang(60) };
    };
    const starting = Array.from({ length: 32 }, (_, i) => frozen(i * 0.5));
    const off = starting.findIndex((s) => s.most === 0);
    const whole = boot("bq25895");
    whole.run(3000);
    const told = whole.text().split("cargador: listo").length - 1;
    expect(told, "says it once, when it is true").toBe(1);
    expect(starting[0]!.most, "by itself, before its program").toBeGreaterThan(0.81);
    expect(off, "off while its limits are written").toBeGreaterThan(0);
    for (const s of [...starting.slice(off), ...[500, 1200, 1700, 2300, 3300].map(frozen)]) expect(s.most, JSON.stringify(s)).toBeLessThanOrEqual(0.81);
    for (const s of starting.slice(0, off)) expect(s.ready, "not told yet to connect the cell").toBe(false);
    expect(starting.at(-1)).toMatchObject({ ready: true, most: 0.77 });
  });
  it("BQ25887: each cell, and which one goes down", () => {
    const b = boot("bq25887");
    const s = b.run(4300);
    expect(s["draining"]).toBe("top");
    expect(b.last()).toMatch(/^corriente: \d+ \+ \d+ mV, diferencia \d+, baja la de arriba$/);
  });
  it("BQ76920: balances the highest, and gives the charge back once it has margin", () => {
    const b = boot("bq76920");
    expect(b.run(2300)["balancing"]).toBe("1");
    expect(b.last()).toContain("baja la 1");
    b.dev.input({ amps: 3, c1: 97 });
    b.run(9000);
    expect(b.text()).toContain("CORTE de carga");
    expect(b.run(20)).toMatchObject({ charge: false, discharge: true });
  });
  it("MAX17048: volts, charge and rate, and one alert at 10 %", () => {
    const b = boot("max17048", { soc: 60, load: 560 });
    b.run(1300);
    expect(b.last()).toMatch(/^celda: 3\.\d{3} V carga: 5\d\.\d % ritmo: -20\.0 %\/h$|^celda: 3\.\d{3} V carga: 60\.0 % ritmo: -20\.0 %\/h$/);
    b.dev.input({ soc: 11, load: 1500 });
    b.run(4000);
    expect(b.text().split("POCA CARGA").length).toBe(2);
  });
  it("STUSB4500: 9 V and 2 A in place of the 20 V it asked for by itself", () => {
    const b = boot("stusb4500");
    expect(b.run(1500)).toMatchObject({ volts: 9, amps: 3, profile: 2 });
    expect(b.last()).toBe("oferta 2 del cargador, hasta 3000 mA");
    const usb = boot("stusb4500", { charger: 1 });
    expect(usb.run(1500)).toMatchObject({ volts: 5, profile: 0 });
    expect(usb.last()).toContain("sin acuerdo");
  });
});

it("a charge's step keeps its energy: what goes in is stored or lost", () => {
  const n = chargeStep({ charger: spec25895(2), spec: INR18650P28A, input: { volts: 9, amps: 3 }, ambientC: 25 }, startCharge({ soc: 0.4, tempC: 25 }), 1);
  expect(n.cell.volts * n.amps).toBeCloseTo(n.cell.storedJ + n.cell.lossJ, 6);
});
