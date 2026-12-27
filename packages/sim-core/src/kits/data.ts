// Línea P, P6: the numbers each lab's kit gives to analyse (packs/lab-kits/data/<ID>.csv). They come out of this
// package's models, or of the lab's real program next to its plant; never typed in by hand. kits.test.ts checks that
// the files are these; UPDATE_KITS=1 writes them again.
import { INR18650P28A, NCR18650B, stepCell } from "../power/cells.ts";
import { bq24074, bq25895, type ChargeState, chargeStep, mcp73831, startCharge } from "../power/charger.ts";
import { packStep, startPack } from "../power/packs.ts";
import { qiChain } from "../power/wireless.ts";
import { boot } from "../systems/boot.ts";
import { PLANTS } from "./systems.ts";

export type Row = readonly (number | string)[];
export interface Table {
  readonly head: readonly string[];
  readonly rows: readonly Row[];
}
/** A repeatable «noise», between −1 and 1. */
function noise(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return (s / 4294967296) * 2 - 1;
  };
}
const r = (v: number, digits = 2): number => Number(v.toFixed(digits));
const range = (from: number, to: number, step: number): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => r(from + i * step, 6));
const lab = (id: string, options: Record<string, number> = {}, folder: "uno" | "kits" = "uno") => {
  const p = PLANTS[id]!;
  return boot(id, p.model, p.pins, { ...p.options, ...options }, folder);
};
export { lab as bootKit };
const n = (state: Readonly<Record<string, unknown>>, key: string): number => (typeof state[key] === "number" ? state[key] : 0);

/** The voltage of a node behind a resistance, with a capacitor, that follows `source`. */
function rc(ohms: number, farads: number, source: (s: number) => number, to: number, step: number): number[] {
  const out: number[] = [];
  let v = 0;
  const dt = step / 50;
  for (let t = 0; t <= to + 1e-12; t += step) {
    out.push(v);
    for (let k = 0; k < 50; k++) v += (source(t + k * dt) - v) * (1 - Math.exp(-dt / (ohms * farads)));
  }
  return out;
}

/** The same table as POT-02's program: a voltage at rest, read as a charge. */
export function percentFrom(v: number): number {
  const V = [3.0, 3.45, 3.68, 3.74, 3.8, 3.87, 3.98, 4.2];
  const P = [0, 5, 10, 20, 40, 60, 80, 100];
  if (v <= V[0]!) return 0;
  const i = V.findIndex((x) => v < x);
  return i < 0 ? 100 : Math.trunc(P[i - 1]! + ((P[i]! - P[i - 1]!) * (v - V[i - 1]!)) / (V[i]! - V[i - 1]!));
}

/** POT-09's example node: what it takes at each moment of one wake. Illustrative figures, as the lab says. */
export const nodeMilliamps = (ms: number): number => (ms < 60 ? 40 : ms < 160 ? 80 : ms < 260 ? (ms % 50 < 20 ? 240 : 100) : ms < 280 ? 40 : 0.035);

export const DATA: Readonly<Record<string, () => Table>> = {
  "MOD-01": () => {
    const supply = (s: number) => Math.min(3.3, (3.3 * s) / 0.004);
    const curves = [0.1e-6, 1e-6, 10e-6].map((c) => rc(10_000, c, supply, 0.06, 0.001));
    return { head: ["t_ms", "vdd_v", "en_100nf_v", "en_1uf_v", "en_10uf_v"], rows: curves[0]!.map((_, i) => [i, r(supply(i / 1000)), ...curves.map((c) => r(c[i]!))]) };
  },
  "MOD-02": () => {
    // 3.3 V behind 1.5 Ω of wires and regulator; 500 mA for 300 µs, as when the radio starts.
    const sag = (farads: number) => {
      let v = 3.3;
      return range(0, 600, 20).map((us) => {
        const now = v;
        for (let k = 0; k < 20; k++) v += (((3.3 - v) / 1.5 - (us + k >= 60 && us + k < 360 ? 0.5 : 0)) / farads) * 1e-6;
        return now;
      });
    };
    const c = [10e-6, 100e-6, 470e-6].map(sag);
    return { head: ["t_us", "v_10uf", "v_100uf", "v_470uf"], rows: range(0, 600, 20).map((us, i) => [us, ...c.map((x) => r(x[i]!, 3))]) };
  },
  "MOD-03": () => ({ head: ["r_kohm", "rise_50pf_ns", "rise_100pf_ns", "rise_200pf_ns"], rows: range(1, 10, 0.5).map((k) => [k, ...[50, 100, 200].map((pf) => r(0.8473 * k * 1000 * pf * 1e-3, 0))]) }),
  "MOD-04": () => ({
    head: ["board", "v3v3", "sda_idle", "scl_idle", "id_0x76", "id_0x68", "errors_in_200"],
    rows: [
      [1, 3.31, 1, 1, "0x61", "0x24", 0],
      [2, 3.3, 1, 1, "0x61", "none", 0],
      [3, 3.29, 1, 1, "0x61", "0x24", 0],
      [4, 2.41, 1, 1, "none", "none", 200],
      [5, 3.3, 1, 1, "0x61", "none", 0],
      [6, 3.31, 1, 0, "none", "none", 200],
      [7, 3.3, 1, 1, "0x61", "0x24", 0],
      [8, 3.3, 1, 1, "0x61", "none", 0],
      [9, 3.29, 1, 1, "0x61", "0x24", 14],
      [10, 3.31, 1, 1, "0x61", "0x24", 0],
      [11, 3.3, 1, 1, "0x61", "0x24", 0],
      [12, 3.3, 1, 1, "0x61", "none", 0],
    ],
  }),
  "POT-01": () => {
    const rnd = noise(7);
    return { head: ["multimeter_v", "program_v"], rows: range(3, 4.2, 0.1).map((v) => [r(v), r(v * 0.97 + 0.03 + rnd() * 0.003, 3)]) };
  },
  "POT-02": () => {
    let cell = { soc: 0.9, tempC: 25 };
    const rows: Row[] = [];
    for (let min = 0; min <= 90; min += 2) {
      const amps = min % 20 >= 10 ? 2 : 0.2;
      const s = stepCell(NCR18650B, cell, -amps, 0, 25);
      rows.push([min, amps, r(s.volts, 3), percentFrom(s.volts), r(cell.soc * 100, 1)]);
      cell = stepCell(NCR18650B, cell, -amps, 120, 25).cell;
    }
    return { head: ["min", "load_a", "volts", "adc_percent", "real_percent"], rows };
  },
  "POT-03": () => {
    const charger = bq24074(0.79);
    let state: ChargeState = startCharge({ soc: -0.008, tempC: 25 });
    let held = false;
    const rows: Row[] = [];
    for (let min = 0; min <= 330; min += 3) {
      const ambientC = min >= 60 && min < 105 ? 2 : 25;
      let now = { volts: 0, amps: 0 };
      for (let k = 0; k < 36; k++) {
        const c = state.cell.tempC;
        // Its 1450 and 1300 mV on TS, with 75 µA through a 103AT.
        held = held ? c < 11.4 : c < 8.9;
        if (held) {
          const idle = stepCell(INR18650P28A, state.cell, 0, 5, ambientC);
          state = { ...state, cell: idle.cell };
          now = { volts: idle.volts, amps: 0 };
        } else {
          const step = chargeStep({ charger, spec: INR18650P28A, input: { volts: 5, amps: 1.36 }, ambientC }, state, 5);
          ({ state } = step);
          now = step;
        }
      }
      rows.push([min, r(now.volts, 3), r(now.amps, 3), r(state.cell.tempC, 1), r(state.cell.soc * 100, 1)]);
    }
    return { head: ["min", "volts", "amps", "cell_c", "charge_percent"], rows };
  },
  "POT-04": () => {
    let state = startCharge({ soc: 0.02, tempC: 25 });
    const rows: Row[] = [];
    for (let min = 0; min <= 420; min += 5) {
      let now = { volts: 0, amps: 0, heatW: 0, junctionC: 25 };
      for (let k = 0; k < 60; k++) {
        const step = chargeStep({ charger: mcp73831(2000), spec: INR18650P28A, input: { volts: 5, amps: 2 }, ambientC: 25 }, state, 5);
        ({ state } = step);
        now = step;
      }
      rows.push([min, r(now.volts, 3), r(now.amps, 3), r(now.heatW), r(now.junctionC, 0)]);
    }
    return { head: ["min", "volts", "amps", "heat_w", "junction_c"], rows };
  },
  // The program asks for 1536 mA: with the chip's 5 % it stays under the cell's 1625.
  "POT-05": () => {
    const inputs = [
      { volts: 5, amps: 0.5 },
      { volts: 9, amps: 2 },
    ];
    let states = inputs.map(() => startCharge({ soc: 0.1, tempC: 25 }));
    const rows: Row[] = [];
    for (let min = 0; min <= 420; min += 5) {
      const amps: number[] = [];
      rows.push([min, ...states.map((s) => r(s.cell.soc * 100, 1))]);
      states = states.map((s, i) => {
        let at = s;
        for (let k = 0; k < 60; k++) {
          const step = chargeStep({ charger: bq25895(1.536), spec: NCR18650B, input: inputs[i]!, ambientC: 25 }, at, 5);
          at = step.state;
          amps[i] = step.amps;
        }
        return at;
      });
      rows[rows.length - 1] = [...rows.at(-1)!, ...amps.map((a) => r(a))];
    }
    return { head: ["min", "left_5v_percent", "left_9v_percent", "amps_5v", "amps_9v"], rows };
  },
  "POT-06": () => {
    const run = (balance: boolean) => {
      let state = startPack([
        { soc: 0.75, tempC: 25 },
        { soc: 0.55, tempC: 25 },
      ]);
      return range(0, 150, 3).map(() => {
        let volts: readonly number[] = [];
        for (let k = 0; k < 36; k++) {
          // About 0.4 A off the fuller cell, or a charger that only watches the sum.
          const step = packStep({ specs: [NCR18650B, NCR18650B], fastA: 1, termA: 0.16, watch: balance ? "cells" : "pack", balance: balance ? { ohms: 9.9, fromV: 3.4, deltaV: 0.04 } : null, ambientC: 25 }, state, 5);
          ({ state, volts } = step);
        }
        return volts;
      });
    };
    const [off, on] = [run(false), run(true)];
    return { head: ["min", "top_without_v", "bottom_without_v", "top_with_v", "bottom_with_v"], rows: range(0, 150, 3).map((min, i) => [min, ...[off[i]![0]!, off[i]![1]!, on[i]![0]!, on[i]![1]!].map((v) => r(v, 3))]) };
  },
  "POT-07": () => {
    // 1 A from 15 %: one cell is cut by the program at 3.1 V, the other only by the protector, at 2.4 V.
    const stops = [3.1, 2.4];
    let cells = stops.map(() => ({ cell: { soc: 0.15, tempC: 25 }, cut: false }));
    const rows: Row[] = [];
    for (let min = 0; min <= 60; min += 1) {
      const volts: number[] = [];
      cells = cells.map((c, i) => {
        let at = c;
        for (let k = 0; k < 12; k++) {
          const step = stepCell(NCR18650B, at.cell, at.cut ? 0 : -1, 5, 25);
          at = { cell: step.cell, cut: at.cut || step.volts < stops[i]! };
          volts[i] = step.volts;
        }
        return at;
      });
      rows.push([min, ...volts.map((v) => r(v, 3))]);
    }
    return { head: ["min", "cut_by_program_v", "cut_by_protector_v"], rows };
  },
  "POT-08": () => ({
    head: ["offset_mm", "pad_w", "cell_w", "total_percent"],
    rows: range(0, 14, 1).map((mm) => {
      const c = qiChain({ outW: 2.5, offsetMm: mm, metal: false, cellV: 3.8 });
      return c.stop ? [mm, 0, 0, 0] : [mm, r(c.inW), r(c.cellW), r(c.total * 100, 1)];
    }),
  }),
  "POT-09": () => ({ head: ["ms", "ma"], rows: range(0, 400, 5).map((ms) => [ms, nodeMilliamps(ms)]) }),
  "POT-10": () => {
    let state = startCharge({ soc: 0.6, tempC: 25 });
    const rows: Row[] = [];
    for (let q = 0; q <= 96; q++) {
      const hour = q / 4;
      // USB from 19 to 23 h; the equipment takes 120 mA from 8 to 18 h and 20 mA the rest.
      const [usb, load] = [hour >= 19 && hour < 23, hour >= 8 && hour < 18 ? 0.12 : 0.02];
      let volts = 0;
      let amps = 0;
      rows.push([hour, usb ? 1 : 0, load * 1000]);
      const left = state.cell.soc * 100;
      for (let k = 0; k < 180; k++) {
        if (usb) {
          const step = chargeStep({ charger: bq25895(1.536), spec: NCR18650B, input: { volts: 9, amps: 2 }, ambientC: 25, loadA: load, powerPath: true }, state, 5);
          ({ state, volts, amps } = step);
        } else {
          const step = stepCell(NCR18650B, state.cell, -load, 5, 25);
          state = startCharge(step.cell);
          [volts, amps] = [step.volts, -load];
        }
      }
      rows[q] = [...rows[q]!, r(left, 1), r(volts, 3), r(amps * 1000, 0)];
    }
    return { head: ["hour", "usb", "load_ma", "left_percent", "volts", "cell_ma"], rows };
  },
  "SEN-01": () => {
    // Two bytes of a scan at 100 kHz: START, address and R/W bit, ACK, STOP. 0x68 answers, 0x69 does not.
    const rows: Row[] = [];
    let us = 0;
    const put = (scl: number, sda: number, wait: number) => {
      rows.push([us, scl, sda]);
      us += wait;
    };
    put(1, 1, 5);
    for (const [address, there] of [[0x68, true], [0x69, false]] as const) {
      put(1, 0, 5);
      const bits = [...Array.from({ length: 8 }, (_, i) => ((address << 1) >> (7 - i)) & 1), there ? 0 : 1];
      for (const bit of bits) {
        put(0, bit, 5);
        put(1, bit, 5);
      }
      put(0, 0, 5);
      put(1, 0, 5);
      put(1, 1, 10);
    }
    return { head: ["t_us", "scl", "sda"], rows };
  },
  "SEN-02": () => {
    const rnd = noise(21);
    // Up the stairs: four floors, resting on each landing.
    const height = (s: number) => Math.min(4, Math.floor(s / 30) + Math.min(1, (s % 30) / 12)) * 3.2;
    return { head: ["t_s", "celsius", "pascal", "humidity_percent"], rows: range(0, 150, 3).map((s) => [s, r(21.4 + s * 0.004 + rnd() * 0.02), r(101_325 * (1 - height(s) / 44_330) ** 5.255 + rnd() * 1.5, 1), r(46 - s * 0.006 + rnd() * 0.1, 1)]) };
  },
  "SEN-03": () => {
    const rnd = noise(33);
    const tilt = (s: number) => (s < 4 ? 0 : s < 6 ? ((s - 4) / 2) * 30 : 30);
    return {
      head: ["t_s", "ax_mg", "ay_mg", "az_mg"],
      rows: range(0, 10, 0.2).map((s) => {
        const a = (tilt(s) * Math.PI) / 180;
        return [s, r(1000 * Math.sin(a) + 18 + rnd() * 4, 0), r(-12 + rnd() * 4, 0), r(1000 * Math.cos(a) + 25 + rnd() * 4, 0)];
      }),
    };
  },
  "SEN-04": () => {
    const rnd = noise(44);
    return {
      head: ["turn_deg", "bx_ut", "by_ut"],
      rows: range(0, 360, 10).map((deg) => {
        const a = (deg * Math.PI) / 180;
        return [deg, r(22 * Math.cos(a) + 18 + rnd() * 0.3, 1), r(22 * Math.sin(a) - 7 + rnd() * 0.3, 1)];
      }),
    };
  },
  // A write of one register: START, 3 bytes with their ACK, STOP = 29 bits. The block: 512 bytes at 20 MHz.
  "SEN-05": () => ({ head: ["i2c_khz", "cs_us", "block_us", "kbytes_per_s"], rows: range(100, 1000, 100).map((khz) => [khz, r(29_000 / khz, 1), r((2 * 29_000) / khz + 204.8, 1), r(512_000 / ((2 * 29_000) / khz + 204.8), 0)]) }),
  "SEN-06": () => {
    const rnd = noise(66);
    const line = (s: number, seq: number): Row => [s, seq, r(21 + s * 0.01 + rnd() * 0.03)];
    // One line a second. The supply goes between t = 41 and t = 63; the count starts again with the board.
    return { head: ["t_s", "seq", "celsius"], rows: [...range(0, 41, 1).map((s) => line(s, s)), ...range(63, 100, 1).map((s) => line(s, s - 63))] };
  },
  "SYS-01": () => {
    const l = lab("SYS-01");
    const rows: Row[] = [];
    for (let s = 0; s <= 24; s += 0.5) {
      l.run(500);
      const st = l.state();
      const duty = Number([...l.text().matchAll(/duty (\d+) %/g)].at(-1)?.[1] ?? 0);
      rows.push([s, r(n(st, "volts")), r(n(st, "soc"), 1), duty]);
    }
    return { head: ["t_s", "pack_v", "charge_percent", "duty_percent"], rows };
  },
  "SYS-02": () => {
    const l = lab("SYS-02");
    const rows: Row[] = [];
    for (let ms = 0; ms <= 5000; ms += 50) {
      if (ms === 1500) l.say("sp 150");
      if (ms === 3000) l.dev.input({ load: 0.2 });
      l.run(50);
      const p = /pid: (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)[^\n]*\n(?![\s\S]*pid:)/.exec(l.text());
      rows.push([r(ms / 1000), Number(p?.[1] ?? 0), r(n(l.state(), "rpm"), 1), Number(p?.[3] ?? 0)]);
    }
    return { head: ["t_s", "target_rpm", "real_rpm", "output_percent"], rows };
  },
  "SYS-03": () => ({
    head: ["steps_per_s", "lost_without_ramp", "lost_with_ramp"],
    rows: [100, 200, 250, 300, 350, 400, 600, 900, 1200, 1500].map((v) => [
      v,
      ...[0, 1].map((ramp) => {
        const l = lab("SYS-03");
        l.run(2000);
        l.say(`vel ${v}`);
        l.run(50);
        l.say(`rampa ${ramp}`);
        l.run(50);
        l.say("va 1");
        l.run(3000);
        return n(l.state(), "lost");
      }),
    ]),
  }),
  "SYS-04": () => {
    const l = lab("SYS-04");
    const rows: Row[] = [];
    l.run(690);
    for (let ms = 0; ms <= 800; ms += 10) {
      const st = l.state();
      rows.push([ms, r(n(st, "ma"), 0), st["pulled"] === true ? 1 : 0]);
      l.run(10);
    }
    return { head: ["t_ms", "ma", "plunger_in"], rows };
  },
  "SYS-05": () => {
    const l = lab("SYS-05");
    const rows: Row[] = [];
    for (let s = 0; s <= 16; s = r(s + 0.1, 1)) {
      if (s === 9) l.dev.input({ block: 35 });
      l.run(100);
      const st = l.state();
      rows.push([s, r(n(st, "mm"), 1), r(n(st, "ma"), 0)]);
    }
    return { head: ["t_s", "mm", "ma"], rows };
  },
  "SYS-06": () => {
    const l = lab("SYS-06");
    const rows: Row[] = [];
    for (let s = 0; s <= 120; s += 3) {
      if (s === 72) l.dev.input({ draught: 0.3 });
      const st = l.state();
      rows.push([s, 60, r(n(st, "plate"), 1), r(n(st, "sensed"), 1)]);
      l.run(3000);
    }
    return { head: ["t_s", "target_c", "plate_c", "sensor_c"], rows };
  },
  "SYS-07": () => {
    const rows: Row[] = [];
    for (const propeller of [0, 1]) {
      const l = lab("SYS-07");
      l.dev.input({ propeller });
      l.run(2300);
      for (const gas of range(0, 100, 10)) {
        l.say(`gas ${gas}`);
        l.run(1500);
        const st = l.state();
        if (propeller) rows[gas / 10] = [...rows[gas / 10]!, r(n(st, "rpm"), 0), r(n(st, "amps"), 1)];
        else rows.push([gas, r(n(st, "us"), 0), r(n(st, "rpm"), 0), r(n(st, "amps"), 1)]);
      }
    }
    return { head: ["throttle_percent", "pulse_us", "free_rpm", "free_a", "loaded_rpm", "loaded_a"], rows };
  },
  "SYS-08": () => {
    const l = lab("SYS-08");
    l.run(1500);
    l.say("dibuja");
    l.run(1000);
    const rows: Row[] = [];
    for (let s = 0; s <= 5; s = r(s + 0.1, 1)) {
      const st = l.state();
      rows.push([s, r(n(st, "x"), 1), r(n(st, "y"), 1), r(n(st, "z"), 1)]);
      l.run(100);
    }
    return { head: ["t_s", "x_mm", "y_mm", "z_mm"], rows };
  },
  "SYS-09": () => {
    const l = lab("SYS-09");
    l.dev.input({ real: 1 });
    l.run(100);
    l.say("cuadrado");
    const rows: Row[] = [];
    const seen = () => {
      const m = [...l.text().matchAll(/esquina: x=(-?\d+) y=(-?\d+) rumbo=(-?[\d.]+)/g)];
      return m;
    };
    rows.push([0, 0, 0, 0, 0, 0]);
    for (let corner = 1; corner <= 4; corner++) {
      while (seen().length < corner) l.run(100);
      const [, x, y] = seen()[corner - 1]!;
      const st = l.state();
      rows.push([corner, Number(x), Number(y), r(n(st, "x"), 0), r(n(st, "y"), 0), r(n(st, "gap"), 0)]);
    }
    return { head: ["corner", "believed_x_mm", "believed_y_mm", "real_x_mm", "real_y_mm", "real_distance_home_mm"], rows };
  },
  "SYS-10": () => {
    // The same orders after homing, and to an axis told to suppose that where it woke up is 0.
    const [homed, blind] = [lab("SYS-10"), lab("SYS-10")];
    homed.run(100);
    blind.run(100);
    homed.say("home");
    blind.say("forzar 1");
    homed.run(15_000);
    blind.run(100);
    const rows = [10, 40, 60, 90, 20, 0].map((mm, i): Row => [
      i + 1,
      mm,
      ...[homed, blind].map((l) => {
        l.say(`ir ${mm}`);
        l.run(4500);
        return r(n(l.state(), "mm"), 1);
      }),
    ]);
    return { head: ["move", "asked_mm", "homed_mm", "not_homed_mm"], rows };
  },
  "SYS-11": () => {
    const l = lab("SYS-11", { rpm: 20 });
    const rows: Row[] = [];
    l.run(400);
    for (let i = 0; i < 40; i++) {
      l.run(250);
      const m = [...l.text().matchAll(/angulo: ([\d.]+) crudo=(\d+) vueltas=(-?\d+)/g)].at(-1);
      rows.push([r((i + 1) * 0.25), Number(m?.[1] ?? 0), Number(m?.[2] ?? 0), Number(m?.[3] ?? 0)]);
    }
    return { head: ["t_s", "angle_deg", "raw", "turns"], rows };
  },
  "SYS-12": () => {
    const l = lab("SYS-12");
    l.run(300);
    const rows: Row[] = [];
    l.say("mueve 1 200");
    for (let ms = 0; ms <= 1000; ms += 20) {
      if (ms === 200) l.say("mueve 2 60");
      const st = l.state();
      rows.push([ms, r(n(st, "servo1"), 1), r(n(st, "servo2"), 1)]);
      l.run(20);
    }
    return { head: ["t_ms", "servo1_deg", "servo2_deg"], rows };
  },
  "SYS-13": () => {
    const l = lab("SYS-13");
    l.run(3000);
    l.dev.input({ hold: 0 });
    const rows: Row[] = [];
    for (let s = 0; s <= 12; s = r(s + 0.1, 1)) {
      if (s === 6) l.dev.input({ shove: 0.4 });
      l.run(100);
      const st = l.state();
      rows.push([s, r(n(st, "tilt")), r(n(st, "x"), 0)]);
    }
    return { head: ["t_s", "tilt_deg", "x_mm"], rows };
  },
};

export const csv = (t: Table): string => `${[t.head.join(","), ...t.rows.map((x) => x.join(","))].join("\n")}\n`;
