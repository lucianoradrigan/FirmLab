import {
  adcSettleTime,
  chargerCurrentMa,
  i2cResistanceWindow,
  i2cRiseTime,
  ldoLossW,
  rcCutoff,
  reflection,
  rs485IdleVoltage,
  traceBudget,
  traceWidthMm,
} from "@/domain/pcb/calc";
import type { TutorialGroup } from "@/content/pcb-tutorials";

// The calculators page, declared: each field in the unit the handbook uses (labels and units are
// i18n keys pcb:calc.<id>.*), the formula as TeX and the handbook section that derives it. The maths
// is domain/pcb/calc.ts, ported from the handbook's Python and tested against its cases.

export interface CalcField {
  readonly id: string;
  readonly unit: string;
  readonly value: number;
  readonly min?: number;
}

export interface CalcRow {
  readonly id: string;
  readonly value: number;
  readonly unit: string;
  readonly digits: number;
}

/** Etapa 15.2: good, take care, or wrong. Only where the handbook states the rule; no invented margin. */
export type Verdict = "ok" | "warn" | "bad";

export interface CalcResult {
  readonly rows: readonly CalcRow[];
  /**
   * The handbook's own rule: an I²C window that exists (bad) with the chosen pull-up inside it (ok)
   * or outside it (warn: another value works); a fail-safe bias of at least 200 mV.
   */
  readonly verdict?: Verdict;
}

export interface Calculator {
  readonly id: string;
  /** Etapa 15.2: the PCB topic it serves (its colour and icon on the calculators page). */
  readonly topic: TutorialGroup;
  readonly unit: string;
  readonly tex: string;
  readonly fields: readonly CalcField[];
  readonly compute: (v: Readonly<Record<string, number>>) => CalcResult;
}

const n = (v: Readonly<Record<string, number>>, id: string) => v[id] ?? Number.NaN;

export const CALCULATORS: readonly Calculator[] = [
  {
    id: "trace",
    topic: "power",
    unit: "worked-method-trace-width-from-resistance-loss-and-temperature",
    tex: String.raw`w = \frac{\rho(T)\,L\,I}{t\,\Delta V_{\max}},\quad \rho(T)=\rho_{20}\,[1+\alpha_{Cu}(T-20\,^{\circ}\mathrm{C})]`,
    fields: [
      { id: "current", unit: "A", value: 2.5, min: 0 },
      { id: "length", unit: "mm", value: 60, min: 0 },
      { id: "copper", unit: "µm", value: 35, min: 1 },
      { id: "drop", unit: "mV", value: 50, min: 0.001 },
      { id: "temp", unit: "°C", value: 70 },
    ],
    compute: (v) => {
      const w = traceWidthMm(n(v, "current"), n(v, "length"), n(v, "copper"), n(v, "drop"), n(v, "temp"));
      const b = traceBudget(n(v, "current"), n(v, "length"), w, n(v, "copper"), n(v, "temp"));
      return {
        rows: [
          { id: "width", value: w, unit: "mm", digits: 3 },
          { id: "resistance", value: b.r * 1e3, unit: "mΩ", digits: 1 },
          { id: "loss", value: b.loss, unit: "W", digits: 3 },
        ],
      };
    },
  },
  {
    id: "i2c",
    topic: "signal",
    unit: "guided-kicad-mini-tutorial-i-2c-pull-ups-connector-esd-and",
    tex: String.raw`R_{p,\min}=\frac{V_{DD}-V_{OL,\max}}{I_{OL}},\qquad R_{p,\max}=\frac{t_{r,\max}}{0.8473\,C_{bus}}`,
    fields: [
      { id: "vdd", unit: "V", value: 3.3, min: 0 },
      { id: "vol", unit: "V", value: 0.4, min: 0 },
      { id: "iol", unit: "mA", value: 3, min: 0.001 },
      { id: "tr", unit: "ns", value: 300, min: 1 },
      { id: "cbus", unit: "pF", value: 100, min: 1 },
      { id: "rp", unit: "kΩ", value: 2.2, min: 0.001 },
    ],
    compute: (v) => {
      const w = i2cResistanceWindow(n(v, "vdd"), n(v, "vol"), n(v, "iol") * 1e-3, n(v, "tr") * 1e-9, n(v, "cbus") * 1e-12);
      const rp = n(v, "rp") * 1e3;
      return {
        verdict: !w.feasible ? "bad" : rp >= w.rMin && rp <= w.rMax ? "ok" : "warn",
        rows: [
          { id: "rmin", value: w.rMin, unit: "Ω", digits: 0 },
          { id: "rmax", value: w.rMax, unit: "Ω", digits: 0 },
          { id: "rise", value: i2cRiseTime(rp, n(v, "cbus") * 1e-12) * 1e9, unit: "ns", digits: 1 },
        ],
      };
    },
  },
  {
    id: "reflection",
    topic: "signal",
    unit: "reflection-s-parameters-and-a-reproducible-two-port-exercise",
    tex: String.raw`\Gamma=\frac{Z_L-Z_0}{Z_L+Z_0},\qquad RL=-20\log_{10}|\Gamma|`,
    fields: [
      { id: "zl", unit: "Ω", value: 100, min: 0 },
      { id: "z0", unit: "Ω", value: 50, min: 0.001 },
    ],
    compute: (v) => {
      const r = reflection(n(v, "zl"), n(v, "z0"));
      return {
        rows: [
          { id: "gamma", value: r.gamma, unit: "", digits: 4 },
          { id: "rl", value: r.returnLossDb, unit: "dB", digits: 2 },
        ],
      };
    },
  },
  {
    id: "rs485",
    topic: "signal",
    unit: "guided-kicad-laboratory-serial-link-routing-pull-ups-termination",
    tex: String.raw`V_{idle}=V_{CC}\,\frac{R_{diff}}{R_{up}+R_{diff}+R_{down}}`,
    fields: [
      { id: "vcc", unit: "V", value: 3.3, min: 0 },
      { id: "rup", unit: "Ω", value: 390, min: 0.001 },
      { id: "rdown", unit: "Ω", value: 390, min: 0.001 },
      { id: "rdiff", unit: "Ω", value: 60, min: 0.001 },
    ],
    compute: (v) => {
      const idle = rs485IdleVoltage(n(v, "vcc"), n(v, "rup"), n(v, "rdown"), n(v, "rdiff"));
      return { verdict: idle >= 0.2 ? "ok" : "bad", rows: [{ id: "idle", value: idle * 1e3, unit: "mV", digits: 0 }] };
    },
  },
  {
    id: "adc",
    topic: "projects",
    unit: "guided-kicad-laboratory-adc-noise-settling-filtering-and",
    tex: String.raw`t_{settle}=R\,C\,\ln 2^{N+1},\qquad f_c=\frac{1}{2\pi R_f C_f}`,
    fields: [
      { id: "r", unit: "kΩ", value: 10, min: 0 },
      { id: "c", unit: "pF", value: 10, min: 0 },
      { id: "bits", unit: "bit", value: 12, min: 1 },
      { id: "rf", unit: "Ω", value: 1000, min: 0.001 },
      { id: "cf", unit: "nF", value: 100, min: 0.001 },
    ],
    compute: (v) => ({
      rows: [
        { id: "settle", value: adcSettleTime(n(v, "r") * 1e3, n(v, "c") * 1e-12, n(v, "bits")) * 1e6, unit: "µs", digits: 3 },
        { id: "cutoff", value: rcCutoff(n(v, "rf"), n(v, "cf") * 1e-9), unit: "Hz", digits: 1 },
      ],
    }),
  },
  {
    id: "power",
    topic: "power",
    unit: "guided-kicad-laboratory-rechargeable-battery-mcp73831-charger",
    tex: String.raw`I_{REG}\approx\frac{1000\,\mathrm{V}}{R_{PROG}},\qquad P_{LDO}\approx(V_{in}-V_{out})\,I_{load}`,
    fields: [
      { id: "rprog", unit: "kΩ", value: 10, min: 0.001 },
      { id: "vin", unit: "V", value: 4.2, min: 0 },
      { id: "vout", unit: "V", value: 3.3, min: 0 },
      { id: "load", unit: "mA", value: 200, min: 0 },
    ],
    compute: (v) => ({
      rows: [
        { id: "charge", value: chargerCurrentMa(n(v, "rprog")), unit: "mA", digits: 0 },
        { id: "ldo", value: ldoLossW(n(v, "vin"), n(v, "vout"), n(v, "load") * 1e-3), unit: "W", digits: 3 },
      ],
    }),
  },
];

/** The result, or null when an input is missing, out of range or the maths refuses it. */
export function safeCompute(calc: Calculator, raw: Readonly<Record<string, string>>): CalcResult | null {
  const values: Record<string, number> = {};
  for (const f of calc.fields) {
    const v = Number((raw[f.id] ?? "").replace(",", "."));
    if (!Number.isFinite(v) || (f.min !== undefined && v < f.min)) return null;
    values[f.id] = v;
  }
  try {
    const result = calc.compute(values);
    return result.rows.every((r) => Number.isFinite(r.value) || r.value === Number.POSITIVE_INFINITY) ? result : null;
  } catch {
    return null;
  }
}
