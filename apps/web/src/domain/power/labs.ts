import {
  AP2112K,
  balanceMinutes,
  type Balancer,
  batteryError,
  bleedAmps,
  bleedWatts,
  bq24074,
  bq25895,
  cellFuse,
  type CellSpec,
  type ChargeRun,
  type ChargerSpec,
  type ChargeSample,
  type ChargeStage,
  type Divider,
  dividerAmps,
  HY2213,
  INR18650P28A,
  JEITA,
  linearWatts,
  mcp73831,
  NCR18650B,
  ocv,
  packRange,
  type PackRun,
  pinVolts,
  qiChain,
  type QiChain,
  reviewDivider,
  runCharge,
  runPack,
  type Runtime,
  runtime,
  settling,
  socAt,
  tau,
  TPS63020,
} from "@firmlab/sim-core/power";

// Línea P, P5: what each block's page asks of the power model (sim-core/power), with what the reader
// chose. No text here: a finding is a key, and its figures.

export type XY = readonly [x: number, y: number];
export interface Finding {
  readonly id: string;
  readonly level: "error" | "warning" | "ok";
  readonly values?: Readonly<Record<string, number>>;
}

// ── 1. Reading the battery ──────────────────────────────────────────────────────────────────

export interface AdcChoice {
  readonly cells: 1 | 2 | 3;
  readonly topK: number;
  readonly nf: number;
  readonly switched: boolean;
}
export function adcLab(c: AdcChoice) {
  const d: Divider = { top: c.topK * 1000, bottom: 100_000, farads: c.nf * 1e-9, switched: c.switched };
  const { min, max } = packRange(c.cells);
  // Not switched, the pin is already at its level when the chip starts. Switched, it rises as it connects.
  const total = Math.max(10, c.switched ? 8 * tau(d) * 1000 : 0);
  const line = (v: number): XY[] => Array.from({ length: 101 }, (_, i) => [(i * total) / 100, c.switched ? settling(d, v, (i * total) / 100_000) : pinVolts(d, v)]);
  return {
    full: line(max),
    empty: line(min),
    totalMs: total,
    maxV: max,
    pinMax: pinVolts(d, max),
    amps: dividerAmps(d, max),
    tauMs: tau(d) * 1000,
    errorV: batteryError(d),
    // The same error on the flat part of the curve, as charge of one cell.
    errorSoc: socAt(3.8 + batteryError(d) / c.cells) - socAt(3.8 - batteryError(d) / c.cells),
    findings: reviewDivider(d, min, max).map((id): Finding => ({ id, level: id === "too-high" || id === "boot-trap" ? "error" : "warning" })),
  };
}

// ── 2 to 4 and 6. Charging ──────────────────────────────────────────────────────────────────

export interface Band {
  readonly from: number;
  readonly to: number;
  readonly stage: ChargeStage;
}
/** The stretches of a charge, in hours. */
export function stagesOf(samples: readonly ChargeSample[]): Band[] {
  const out: { from: number; to: number; stage: ChargeStage }[] = [];
  for (const s of samples) {
    const h = s.s / 3600;
    const last = out.at(-1);
    if (last && last.stage === s.stage) last.to = h;
    else {
      if (last) last.to = h;
      out.push({ from: h, to: h, stage: s.stage });
    }
  }
  return out;
}
export const lineOf = (run: ChargeRun, of: (s: ChargeSample) => number): XY[] => run.samples.map((s) => [s.s / 3600, of(s)]);
/** Shorter once it is done: half an hour after the end, in whole half hours. */
const until = (doneS: number | null, most: number) => (doneS === null ? most : Math.min(most, Math.ceil(doneS / 1800 + 1) * 1800));
const twice = (run: (maxS: number) => ChargeRun, most: number): ChargeRun => {
  const first = run(most);
  const end = until(first.doneS, most);
  return end < most ? run(end) : first;
};

export const CASES = ["normal", "low", "dead", "none", "cold", "cool", "hot"] as const;
export type ChargeCase = (typeof CASES)[number];
const CASE_C: Readonly<Record<ChargeCase, number>> = { normal: 25, low: 25, dead: 25, none: 25, cold: -5, cool: 6, hot: 55 };
const CASE_SOC: Readonly<Record<ChargeCase, number>> = { normal: 0.1, low: -0.01, dead: -0.1, none: 0, cold: 0.1, cool: 0.1, hot: 0.1 };

/** The circuit's BQ24074: 890/1.13 kΩ, 1610/1.18 kΩ at the input, and TMR 46.4 kΩ × 48 s/kΩ. */
export const SAFE: ChargerSpec = { ...bq24074(890 / 1130), preS: 46.4 * 48, fastS: 46.4 * 480 };
export function chargeLab(which: ChargeCase, profile: "window" | "jeita") {
  const charger = profile === "jeita" ? { ...SAFE, temp: JEITA } : SAFE;
  const tempC = CASE_C[which];
  const run = twice(
    (maxS) => runCharge({ cell: which === "none" ? null : NCR18650B, start: { soc: CASE_SOC[which], tempC }, charger, input: { volts: 5, amps: 1610 / 1180 }, ambient: tempC, maxS, stepS: 10 }),
    8 * 3600,
  );
  const first = run.samples[0];
  const top = Math.max(...run.samples.map((s) => s.amps));
  const findings: Finding[] = [{ id: which, level: which === "normal" || which === "low" ? "ok" : which === "cool" ? "warning" : "error", values: { v: first?.volts ?? 0 } }];
  // The cell's own sheet: a quarter of its capacity under 10 °C.
  if (which === "cool") findings.push(top > NCR18650B.coolChargeA ? { id: "over-cool", level: "error", values: { a: top, max: NCR18650B.coolChargeA } } : { id: "under-cool", level: "ok", values: { a: top, max: NCR18650B.coolChargeA } });
  return { run, top, findings };
}

export interface LinearChoice {
  readonly ohms: number;
  readonly inputV: number;
  readonly theta: 230 | 130;
  readonly ambientC: number;
}
export function linearLab(c: LinearChoice) {
  const charger = mcp73831(c.ohms, c.theta);
  const run = twice((maxS) => runCharge({ cell: NCR18650B, start: { soc: 0, tempC: c.ambientC }, charger, input: { volts: c.inputV, amps: 2 }, ambient: c.ambientC, maxS, stepS: c.ohms > 5000 ? 30 : 10 }), 48 * 3600);
  const real = Math.max(...run.samples.map((s) => s.amps));
  // If heat did not lower the current: at the start of the fast charge, with the cell at 3.0 V.
  const wouldW = linearWatts(c.inputV, 3, charger.fastA);
  const findings: Finding[] = [];
  if (real < charger.fastA * 0.95) findings.push({ id: "throttled", level: "warning", values: { set: charger.fastA * 1000, real: real * 1000 } });
  else findings.push({ id: "cool-enough", level: "ok" });
  if (c.inputV < 4.7) findings.push({ id: "short-input", level: "warning" });
  return { run, set: charger.fastA, real, wouldW, wouldC: c.ambientC + c.theta * wouldW, maxW: Math.max(...run.samples.map((s) => s.heatW)), findings };
}

export const FAST_CELLS = { ncr: NCR18650B, p28a: INR18650P28A } as const;
export const INPUTS = { usb: { volts: 5, amps: 0.5 }, c15: { volts: 5, amps: 1.5 }, pd9: { volts: 9, amps: 2 } } as const;
export interface FastChoice {
  readonly cell: keyof typeof FAST_CELLS;
  readonly amps: number;
  readonly input: keyof typeof INPUTS;
  readonly tempC: number;
  /** The program lowers the current when the cell is cool. */
  readonly firmware: boolean;
}
export function fastLab(c: FastChoice) {
  const spec: CellSpec = FAST_CELLS[c.cell];
  const temp = c.firmware ? { min: 0, max: 45, cool: Math.max(spec.coolC, 0.01), coolFactor: Math.min(1, spec.coolChargeA / c.amps) } : { min: 0, max: 45 };
  const go = (amps: number) => (maxS: number) => runCharge({ cell: spec, start: { soc: 0.1, tempC: c.tempC }, charger: bq25895(amps, 0.256, temp), input: INPUTS[c.input], ambient: c.tempC, maxS, stepS: 10 });
  // Both to the end of the longer one, on the same hours.
  const [first, second] = [go(c.amps)(12 * 3600), go(0.512)(12 * 3600)];
  const end = Math.max(until(first.doneS, 12 * 3600), until(second.doneS, 12 * 3600));
  const [run, slow] = [go(c.amps)(end), go(0.512)(end)];
  const real = Math.max(0, ...run.samples.map((s) => s.amps));
  const cool = c.tempC < spec.coolC;
  const limit = cool ? spec.coolChargeA : spec.maxChargeA;
  const findings: Finding[] = [];
  if (run.end === "cold" || run.end === "hot") findings.push({ id: run.end, level: "error" });
  else {
    findings.push(real > limit + 1e-3 ? { id: cool ? "over-cool" : "over-cell", level: "error", values: { a: real, max: limit } } : { id: "within", level: "ok", values: { a: real, max: limit } });
    if (real < c.amps * 0.9 && !(cool && c.firmware)) findings.push({ id: "input-limited", level: "warning", values: { a: real } });
  }
  return { run, slow, real, limit, capacityMah: spec.capacityMah, findings };
}

// ── 5. Balancing ────────────────────────────────────────────────────────────────────────────

const COMPARED = { fromV: 3.7, deltaV: 0.02 };
export const BALANCERS = {
  none: null,
  resistor: { ohms: 33, ...COMPARED },
  hy2213: { ohms: 62, fromV: HY2213.onV, deltaV: 0, aloneToV: HY2213.offV },
  chip: { ohms: 4.2 / 0.4, ...COMPARED },
} as const satisfies Readonly<Record<string, Balancer | null>>;
export interface BalanceChoice {
  /** How much more charge the second cell starts with, 0…0.2. */
  readonly ahead: number;
  readonly watch: "pack" | "cells";
  readonly balancer: keyof typeof BALANCERS;
}
export interface BalanceLab {
  readonly run: PackRun;
  readonly mah: number;
  readonly amps: number;
  readonly watts: number;
  readonly minutes: number | null;
  readonly packV: number;
  readonly findings: readonly Finding[];
}
export function balanceLab(c: BalanceChoice): BalanceLab {
  const balance = BALANCERS[c.balancer];
  const ohms = balance?.ohms ?? null;
  const run = runPack({
    cells: [0.3, 0.3 + c.ahead].map((soc) => ({ spec: NCR18650B, start: { soc, tempC: 25 } })),
    fastA: 1,
    termA: 0.1,
    watch: c.watch,
    balance,
    maxS: 6 * 3600,
  });
  const mah = c.ahead * NCR18650B.capacityMah;
  const amps = ohms === null ? 0 : bleedAmps(4.2, ohms);
  const findings: Finding[] = [];
  // The sheet gives 4.20 V and no margin over it; a hundredth is rounding.
  if (run.maxCellV > 4.21) findings.push({ id: "overcharged", level: "error", values: { v: run.maxCellV } });
  else findings.push({ id: "safe", level: "ok", values: { v: run.maxCellV } });
  if (run.spreadV > 0.02) findings.push({ id: "uneven", level: "warning", values: { mv: run.spreadV * 1000 } });
  const last = run.samples.at(-1);
  return { run, mah, amps, watts: ohms === null ? 0 : bleedWatts(4.2, ohms), minutes: ohms === null ? null : balanceMinutes(mah, amps), packV: Math.max(...run.samples.map((s) => s.volts), last?.volts ?? 0), findings };
}

// ── 6. The equipment on while it charges ────────────────────────────────────────────────────

/** With `loadA` taken all the time: from the cell's own terminals, or from the charger's output. */
export function shareLab(loadA: number, powerPath: boolean) {
  const run = twice((maxS) => runCharge({ cell: NCR18650B, start: { soc: 0.4, tempC: 25 }, charger: SAFE, input: { volts: 5, amps: 1610 / 1180 }, ambient: 25, load: () => loadA, powerPath, maxS, stepS: 10 }), 10 * 3600);
  const into = run.samples[0]?.amps ?? 0;
  const findings: Finding[] = [];
  if (run.doneS === null) findings.push({ id: into < 0 ? "draining" : "never-done", level: "error" });
  else findings.push({ id: powerPath ? "shared" : "slower", level: powerPath ? "ok" : "warning", values: { h: run.doneS / 3600 } });
  return { run, into, findings };
}

// ── 7. Qi ───────────────────────────────────────────────────────────────────────────────────

export interface QiLab {
  readonly chain: QiChain;
  readonly hours: number | null;
  readonly findings: readonly Finding[];
}
export function qiLab(outW: number, offsetMm: number, metal: boolean): QiLab {
  const chain = qiChain({ outW, offsetMm, metal, cellV: 3.8 });
  const findings: Finding[] = [];
  if (chain.stop) findings.push({ id: chain.stop, level: "error", values: { w: chain.metalW } });
  else {
    findings.push({ id: "works", level: "ok", values: { pc: chain.total * 100 } });
    if (chain.linkFactor < 0.8) findings.push({ id: "offset", level: "warning" });
  }
  // The constant-current part only: 90 % of the charge.
  return { chain, hours: chain.stop ? null : (NCR18650B.capacityMah * 0.9) / 1000 / chain.cellA, findings };
}

// ── 8. The budget ───────────────────────────────────────────────────────────────────────────

export const REGULATORS = { ldo: AP2112K, buckboost: TPS63020 } as const;
export type RegulatorId = keyof typeof REGULATORS;
export interface NodeChoice {
  readonly avgMa: number;
  readonly peakMa: number;
  readonly endV: number;
}
export function nodeLab(c: NodeChoice) {
  const of = (id: RegulatorId) => {
    const reg = REGULATORS[id];
    const r: Runtime = runtime(NCR18650B, reg, c.avgMa / 1000, c.peakMa / 1000, c.endV);
    const curve: XY[] = Array.from({ length: 61 }, (_, i) => [(r.hours * i) / 60, ocv(1 - (r.usable * i) / 60)]);
    return { ...r, curve, fuse: cellFuse(c.peakMa / 1000, reg, NCR18650B.capacityMah / 1000 * 2), heatW: reg.kind === "linear" ? linearWatts(4.2, reg.outV, c.peakMa / 1000) : (reg.outV * c.peakMa) / 1000 / reg.efficiency - (reg.outV * c.peakMa) / 1000 };
  };
  const ldo = of("ldo");
  const buckboost = of("buckboost");
  const findings: Finding[] = [];
  if (c.peakMa > AP2112K.maxA * 1000) findings.push({ id: "ldo-too-small", level: "error", values: { max: AP2112K.maxA * 1000 } });
  if (ldo.stopV > c.endV + 0.05) findings.push({ id: "ldo-stops", level: "warning", values: { v: ldo.stopV, pc: ldo.usable * 100 } });
  if (c.peakMa < 500) findings.push({ id: "wifi-peak", level: "warning" });
  const better: RegulatorId = ldo.hours >= buckboost.hours ? "ldo" : "buckboost";
  findings.push({ id: `better-${better}`, level: "ok" });
  return { ldo, buckboost, findings };
}
