// Línea P, P5.2–P5.4 and P5.6: a single-cell charger as a state machine, one step at a time:
// precharge, constant current, constant voltage, done, recharge; suspended out of temperature; stopped
// by its timers. A linear one turns the difference of voltage into heat, and its own temperature
// lowers the current; a switching one takes from its input the power it gives plus its losses.

import { type CellSpec, type CellState, ocv, resistance, stepCell } from "./cells.ts";

export interface TempWindow {
  /** Suspended below and above. */
  readonly min: number;
  readonly max: number;
  /** Below `cool`, the current times `coolFactor`; above `warm`, a lower voltage. */
  readonly cool?: number;
  readonly coolFactor?: number;
  readonly warm?: number;
  readonly warmV?: number;
}
export interface ChargerSpec {
  readonly kind: "linear" | "buck";
  readonly fastA: number;
  readonly preA: number;
  readonly termA: number;
  readonly fullV: number;
  /** From precharge to fast charge, and where a full cell starts again. */
  readonly preV: number;
  readonly rechargeV: number;
  /** Null: it has no timer or no thermistor. */
  readonly preS: number | null;
  readonly fastS: number | null;
  readonly temp: TempWindow | null;
  /** Junction to air, °C/W, and the share of current left at a junction temperature. */
  readonly thetaJA: number;
  readonly derate: (junctionC: number) => number;
  /** Output over input power of a switching one, by its current. */
  readonly efficiency?: (amps: number) => number;
}

/** Between points, a straight line; outside, the end value. */
export function curve(points: readonly (readonly [number, number])[]): (x: number) => number {
  return (x) => {
    const first = points[0]!;
    if (x <= first[0]) return first[1];
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i]!;
      const [x0, y0] = points[i - 1]!;
      if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
    return points.at(-1)![1];
  };
}

/** MCP73831: I = 1000 V / R (section 5.1.2, p. 15), from 2 kΩ (500 mA) to 67 kΩ (15 mA). */
export const mcp73831Amps = (ohms: number): number => 1000 / ohms;
/**
 * MCP73831T-2ACI, the one in the circuits (DS20001984H). The letters choose its row of the options table (p. 26): "2" is
 * 4.20 V and "AC", precharge 10 % below 66.5 %, end at 7.5 % and recharge below 96.5 %. 230 °C/W; figure 2-10. No
 * thermistor and no timer.
 */
export const mcp73831 = (ohms: number, thetaJA = 230): ChargerSpec => {
  const fastA = mcp73831Amps(ohms);
  return {
    kind: "linear",
    fastA,
    preA: fastA * 0.1,
    termA: fastA * 0.075,
    fullV: 4.2,
    preV: 0.665 * 4.2,
    rechargeV: 0.965 * 4.2,
    preS: null,
    fastS: null,
    temp: null,
    thetaJA,
    derate: curve([[75, 1], [85, 0.93], [95, 0.6], [105, 0.28], [115, 0.08], [125, 0.03], [150, 0]]),
  };
};
/**
 * TP4056 (NanJing Top Power): I = 1200 V / R, 130 mA below 2.9 V with 1.2 kΩ, 145 °C. Where it ends (a
 * tenth), where it starts again and its heat to the air are not in that sheet: illustrative.
 */
export const tp4056 = (ohms: number): ChargerSpec => {
  const fastA = 1200 / ohms;
  return { kind: "linear", fastA, preA: fastA * 0.13, termA: fastA * 0.1, fullV: 4.2, preV: 2.9, rechargeV: 4.05, preS: null, fastS: null, temp: null, thetaJA: 60, derate: curve([[135, 1], [145, 0]]) };
};
/** BQ24074 (SLUS810N): I = 890/R, 3.0 V, ends at 10 %, 30 min and 5 h, 10 kΩ thermistor 0…50 °C, 44.5 °C/W, 125 °C. */
export const bq24074 = (fastA: number): ChargerSpec => ({
  kind: "linear",
  fastA,
  preA: fastA * 0.1,
  termA: fastA * 0.1,
  fullV: 4.2,
  preV: 3.0,
  rechargeV: 4.1,
  preS: 1800,
  fastS: 18_000,
  temp: { min: 0, max: 50 },
  thetaJA: 44.5,
  derate: curve([[120, 1], [130, 0]]),
});
/** The JEITA guideline as the BQ25887's sheet tells it (SLUSD89B, p. 22, and its windows on p. 9): off below 0 and above 60 °C, half the current or less below 10 °C, under 4.1 V a cell above 45 °C. The chip itself starts lower: `sensors/bq25887.ts`. */
export const JEITA: TempWindow = { min: 0, cool: 10, coolFactor: 0.5, warm: 45, warmV: 4.05, max: 60 };
/**
 * BQ25895 (SLUSC88C): 64 mA steps to 5056 mA, 3.0 V, 100 mV to recharge, 4 h and 12 h; 31.8 °C/W; 93 % at
 * 2 A and 91 % at 3 A, the rest of the curve illustrative. By itself it only stops, here below 0
 * and above 45 °C: the sheet's example (p. 23), a 103AT with 5.21 and 29.87 kΩ. Other resistors move it.
 * Lowering the current when cool is the firmware's work (`temp`).
 */
export const bq25895 = (fastA: number, termA = 0.256, temp: TempWindow = { min: 0, max: 45 }): ChargerSpec => ({
  kind: "buck",
  fastA,
  preA: 0.128,
  termA,
  fullV: 4.208,
  preV: 3.0,
  rechargeV: 4.108,
  preS: 14_400,
  fastS: 43_200,
  temp,
  thetaJA: 31.8,
  derate: curve([[118, 1], [125, 0]]),
  efficiency: curve([[0, 0.85], [1, 0.93], [2, 0.93], [3, 0.91], [5, 0.86]]),
});

export type ChargeStage = "no-cell" | "cold" | "hot" | "precharge" | "current" | "voltage" | "done" | "timeout";
export interface ChargeInput {
  /** The supply's volts and the most amps it gives. */
  readonly volts: number;
  readonly amps: number;
}
export interface ChargeOptions {
  readonly cell: CellSpec | null;
  readonly start: CellState;
  readonly charger: ChargerSpec;
  readonly input: ChargeInput;
  /** °C, fixed or by the second. */
  readonly ambient: number | ((s: number) => number);
  /** What the equipment takes meanwhile, A, and where it is connected: on the cell, or on the charger's own output (power path). */
  readonly load?: (s: number) => number;
  readonly powerPath?: boolean;
  readonly maxS?: number;
  readonly stepS?: number;
}
export interface ChargeSample {
  readonly s: number;
  readonly volts: number;
  /** Into the cell; negative: the cell is giving. */
  readonly amps: number;
  readonly soc: number;
  readonly cellC: number;
  readonly junctionC: number;
  readonly stage: ChargeStage;
  /** Heat in the charger, W. */
  readonly heatW: number;
}
export interface ChargeRun {
  readonly samples: readonly ChargeSample[];
  /** When the charger said it was done; null: it never did. */
  readonly doneS: number | null;
  readonly end: ChargeStage;
  readonly maxV: number;
  readonly maxCellC: number;
  readonly maxJunctionC: number;
  /** Joules into the cell, kept in it, and lost in it; and lost in the charger. */
  readonly energy: { readonly in: number; readonly stored: number; readonly cellLoss: number; readonly chargerLoss: number };
}

/** The most a charger can push at this cell voltage: its setting, its input and its own heat. */
export function chargerAmps(c: ChargerSpec, wanted: number, cellV: number, input: ChargeInput, inputLeftA: number, ambientC: number): { amps: number; junctionC: number; heatW: number } {
  if (input.volts <= cellV + (c.kind === "linear" ? 0.05 : 0.2)) return { amps: 0, junctionC: ambientC, heatW: 0 };
  const heat = (a: number) => (c.kind === "linear" ? (input.volts - cellV) * a : cellV * a * (1 / (c.efficiency?.(a) ?? 0.9) - 1));
  const cap = c.kind === "linear" ? inputLeftA : (inputLeftA * input.volts * (c.efficiency?.(wanted) ?? 0.9)) / cellV;
  const most = Math.max(0, Math.min(wanted, cap));
  const allowed = (a: number) => wanted * c.derate(ambientC + c.thetaJA * heat(a));
  let amps = most;
  if (allowed(most) < most) {
    // More current, more heat, less current allowed: one crossing.
    let lo = 0;
    let hi = most;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (allowed(mid) > mid) lo = mid;
      else hi = mid;
    }
    amps = lo;
  }
  return { amps, heatW: heat(amps), junctionC: ambientC + c.thetaJA * heat(amps) };
}

/** A charge as it goes: the cell, where the charger is, and how long its timers have counted. */
export interface ChargeState {
  readonly cell: CellState;
  readonly stage: ChargeStage;
  readonly preS: number;
  readonly fastS: number;
}
export const startCharge = (cell: CellState): ChargeState => ({ cell, stage: "precharge", preS: 0, fastS: 0 });
export interface ChargeStepInput {
  readonly charger: ChargerSpec;
  readonly spec: CellSpec;
  readonly input: ChargeInput;
  readonly ambientC: number;
  readonly loadA?: number;
  readonly powerPath?: boolean;
}
export interface ChargeStep {
  readonly state: ChargeState;
  /** At the cell's terminals, and into it. */
  readonly volts: number;
  readonly amps: number;
  readonly junctionC: number;
  readonly heatW: number;
  readonly cell: ReturnType<typeof stepCell>;
}

/** The charger and its cell, `dt` seconds later (a few seconds at most: the current is taken as constant). */
export function chargeStep(o: ChargeStepInput, was: ChargeState, dt: number): ChargeStep {
  const { charger: c, ambientC } = o;
  const loadA = o.loadA ?? 0;
  const { cell } = was;
  let { stage, preS, fastS } = was;
  const open = ocv(cell.soc);
  const r = resistance(o.spec, cell.tempC);
  const w = c.temp;
  const cold = w !== null && cell.tempC < w.min;
  const hot = w !== null && cell.tempC > w.max;
  const fullV = w?.warm !== undefined && w.warmV !== undefined && cell.tempC > w.warm ? w.warmV : c.fullV;
  const factor = w?.cool !== undefined && cell.tempC < w.cool ? (w.coolFactor ?? 1) : 1;
  // Where the load hangs: on the cell it takes from the same current; on a power path, from the input first.
  const shared = o.powerPath ? 0 : loadA;
  const inputLeft = Math.max(0, o.input.amps - (o.powerPath ? loadA : 0));
  const lacking = o.powerPath ? Math.max(0, loadA - o.input.amps) : loadA;
  let chargerA = 0;
  let heatW = 0;
  let junctionC = ambientC;
  if (stage !== "timeout") {
    if (cold || hot) stage = cold ? "cold" : "hot";
    else if (stage === "done") {
      if (open - lacking * r < c.rechargeV) stage = "current";
    } else {
      const pre = open < c.preV;
      const wanted = pre ? c.preA : c.fastA * factor;
      const push = chargerAmps(c, wanted, Math.max(open, 0.5), o.input, inputLeft, ambientC);
      // Never past the full voltage at the cell's terminals.
      const byVolts = Math.max(0, (fullV - open) / r + shared);
      chargerA = Math.min(push.amps, byVolts);
      const limited = chargerA < push.amps - 1e-9;
      heatW = chargerA > 0 ? (push.heatW * chargerA) / Math.max(push.amps, 1e-9) : 0;
      junctionC = ambientC + c.thetaJA * heatW;
      stage = pre ? "precharge" : limited ? "voltage" : "current";
      if (pre) preS += dt;
      else fastS += dt;
      if ((c.preS !== null && preS > c.preS && pre) || (c.fastS !== null && fastS > c.fastS)) stage = "timeout";
      else if (stage === "voltage" && chargerA <= c.termA) {
        stage = "done";
        fastS = 0;
      }
      if (stage === "timeout" || stage === "done") {
        chargerA = 0;
        heatW = 0;
        junctionC = ambientC;
      }
    }
  }
  // What the input does not give the load, the cell does.
  const amps = chargerA - lacking;
  const next = stepCell(o.spec, cell, amps, dt, ambientC);
  return { state: { cell: next.cell, stage, preS, fastS }, volts: open + amps * r, amps, junctionC, heatW, cell: next };
}

export function runCharge(o: ChargeOptions): ChargeRun {
  const c = o.charger;
  const dt = o.stepS ?? 5;
  const end = o.maxS ?? 12 * 3600;
  const air = (s: number) => (typeof o.ambient === "number" ? o.ambient : o.ambient(s));
  const samples: ChargeSample[] = [];
  const energy = { in: 0, stored: 0, cellLoss: 0, chargerLoss: 0 };
  let state = startCharge(o.start);
  let doneS: number | null = null;
  let maxV = 0;
  let maxCellC = o.start.tempC;
  let maxJunctionC = air(0);
  const every = Math.max(1, Math.round(end / dt / 400));
  for (let i = 0; i * dt <= end; i++) {
    const s = i * dt;
    const ambientC = air(s);
    if (!o.cell) {
      // Nothing between its terminals: the output rises to the full voltage and no current flows.
      if (i % every === 0) samples.push({ s, volts: c.fullV, amps: 0, soc: 0, cellC: ambientC, junctionC: ambientC, stage: "no-cell", heatW: 0 });
      maxV = c.fullV;
      continue;
    }
    const was = state.cell;
    const n = chargeStep({ charger: c, spec: o.cell, input: o.input, ambientC, loadA: o.load?.(s) ?? 0, powerPath: o.powerPath ?? false }, state, dt);
    if (n.state.stage === "done" && state.stage !== "done") doneS ??= s;
    if (i % every === 0) samples.push({ s, volts: n.volts, amps: n.amps, soc: was.soc, cellC: was.tempC, junctionC: n.junctionC, stage: n.state.stage, heatW: n.heatW });
    maxV = Math.max(maxV, n.volts);
    maxCellC = Math.max(maxCellC, n.state.cell.tempC);
    maxJunctionC = Math.max(maxJunctionC, n.junctionC);
    energy.in += n.cell.volts * n.amps * dt;
    energy.stored += n.cell.storedJ;
    energy.cellLoss += n.cell.lossJ;
    energy.chargerLoss += n.heatW * dt;
    state = n.state;
  }
  return { samples, doneS, end: o.cell ? state.stage : "no-cell", maxV, maxCellC, maxJunctionC, energy };
}

/** Heat of a linear part, W: the current times the voltage it takes off. */
export const linearWatts = (vIn: number, vOut: number, amps: number): number => Math.max(0, vIn - vOut) * amps;

/**
 * What a 103AT thermistor leaves on the TS pin of TI's chargers, in % of REGN, with the divider their
 * sheets work out: 5.24 kΩ up and 30.31 kΩ down (BQ25887, p. 23; the BQ25895's, 5.21 and 29.87, give the same).
 */
export function tsPercent(tempC: number): number {
  const ntc = 10_000 * Math.exp(3435 * (1 / (tempC + 273.15) - 1 / 298.15));
  const low = (ntc * 30_310) / (ntc + 30_310);
  return (100 * low) / (low + 5240);
}
