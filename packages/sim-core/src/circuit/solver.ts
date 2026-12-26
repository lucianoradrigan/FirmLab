// Línea P, P4.1: a small circuit solver for what the course teaches with resistors, capacitors,
// supplies, diodes and switches: dividers, RC filters, a reset line, a battery on a pin. Modified
// nodal analysis; the diode by Newton's method; time by TR-BDF2 (Bank et al., 1985), restarted when a
// switch moves or a source jumps: second order, and it damps what is much faster than a step (a button
// on a capacitor), where the trapezoidal rule alone rings. It is not SPICE: no
// inductors, no transistors, a few dozen nodes. Its tests compare it with exact solutions (0.1 %).

/** Ground is always this node. */
export const GND = "0";

export type Element =
  | { readonly kind: "resistor"; readonly a: string; readonly b: string; readonly ohms: number }
  | { readonly kind: "capacitor"; readonly a: string; readonly b: string; readonly farads: number; /** Its voltage (a − b) at t = 0; absent: 0 V. */ readonly start?: number }
  /** A voltage source: `plus` is `volts` above `minus`; `ohms` is its own resistance. */
  | { readonly kind: "source"; readonly plus: string; readonly minus: string; readonly volts: number | ((t: number) => number); readonly ohms?: number; readonly name?: string }
  /** A current that goes in at `to` and comes out of `from`: a load, by its consumption. */
  | { readonly kind: "current"; readonly from: string; readonly to: string; readonly amps: number | ((t: number) => number) }
  | { readonly kind: "diode"; readonly anode: string; readonly cathode: string; /** Saturation current (A) and ideality factor. */ readonly is?: number; readonly n?: number }
  | { readonly kind: "switch"; readonly a: string; readonly b: string; readonly closed: boolean | ((t: number) => boolean) };

/** The voltage of each node, and the current out of each named source's + terminal. */
export interface Solution {
  readonly t: number;
  volts(node: string): number;
  /** What a named source delivers (A). */
  amps(source: string): number;
}

/** kT/q at 25 °C. */
export const THERMAL_VOLTS = 0.025693;
const CLOSED_OHMS = 0.01;
const OPEN_OHMS = 1e12;
/** To every node, so that one with nothing on it still has a voltage. */
const LEAK = 1e-12;
/** A capacitor right after a jump: its voltage, behind this resistance. */
const HOLD_OHMS = 1e-3;
const DIODE = { is: 1e-14, n: 1 };
const NEWTON_MAX = 200;

const at = <T>(v: T | ((t: number) => T), t: number): T => (typeof v === "function" ? (v as (t: number) => T)(t) : v);

/** Gaussian elimination with partial pivoting; `m` is n rows of n + 1. */
function solveLinear(m: Float64Array[], n: number): Float64Array {
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[best]![c]!)) best = r;
    if (Math.abs(m[best]![c]!) < 1e-300) throw new Error("circuit without a solution: a loop of sources, or a node on its own");
    [m[c], m[best]] = [m[best]!, m[c]!];
    const pivot = m[c]!;
    for (let r = c + 1; r < n; r++) {
      const row = m[r]!;
      const f = row[c]! / pivot[c]!;
      if (f === 0) continue;
      for (let k = c; k <= n; k++) row[k]! -= f * pivot[k]!;
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r]![n]!;
    for (let k = r + 1; k < n; k++) s -= m[r]![k]! * x[k]!;
    x[r] = s / m[r]![r]!;
  }
  return x;
}

interface CapState {
  volts: number;
  amps: number;
}
/** A capacitor within a step: a conductance and a current beside it; null: open. */
type Companion = (farads: number, index: number) => { readonly g: number; readonly i: number } | null;
/** TR-BDF2's first stage, as a part of the step: with it both stages weigh the capacitor the same. */
const GAMMA = 2 - Math.SQRT2;

export class Circuit {
  private readonly elements: readonly Element[];
  private readonly nodes = new Map<string, number>();
  private readonly sources: Extract<Element, { kind: "source" }>[];
  private guess: Float64Array;

  constructor(elements: readonly Element[]) {
    this.elements = elements;
    const add = (node: string) => {
      if (node !== GND && !this.nodes.has(node)) this.nodes.set(node, this.nodes.size);
    };
    for (const e of elements) {
      if (e.kind === "source") [e.plus, e.minus].forEach(add);
      else if (e.kind === "current") [e.from, e.to].forEach(add);
      else if (e.kind === "diode") [e.anode, e.cathode].forEach(add);
      else [e.a, e.b].forEach(add);
      if (e.kind === "resistor" && !(e.ohms > 0)) throw new Error("a resistor needs more than 0 Ω");
      if (e.kind === "capacitor" && !(e.farads > 0)) throw new Error("a capacitor needs more than 0 F");
    }
    this.sources = elements.filter((e) => e.kind === "source");
    this.guess = new Float64Array(this.nodes.size + this.sources.length);
  }

  private solve(t: number, companion: Companion): Float64Array {
    const N = this.nodes.size;
    const size = N + this.sources.length;
    const idx = (node: string) => (node === GND ? -1 : (this.nodes.get(node) ?? -1));
    let x = this.guess;
    for (let turn = 0; turn < NEWTON_MAX; turn++) {
      const m = Array.from({ length: size }, () => new Float64Array(size + 1));
      const conduct = (a: number, b: number, g: number) => {
        if (a >= 0) m[a]![a]! += g;
        if (b >= 0) m[b]![b]! += g;
        if (a >= 0 && b >= 0) {
          m[a]![b]! -= g;
          m[b]![a]! -= g;
        }
      };
      /** A current into `to`, out of `from`. */
      const inject = (from: number, to: number, i: number) => {
        if (to >= 0) m[to]![size]! += i;
        if (from >= 0) m[from]![size]! -= i;
      };
      for (let k = 0; k < N; k++) m[k]![k]! += LEAK;
      let cap = 0;
      let src = 0;
      for (const e of this.elements) {
        switch (e.kind) {
          case "resistor":
            conduct(idx(e.a), idx(e.b), 1 / e.ohms);
            break;
          case "switch":
            conduct(idx(e.a), idx(e.b), 1 / (at(e.closed, t) ? CLOSED_OHMS : OPEN_OHMS));
            break;
          case "current":
            inject(idx(e.from), idx(e.to), at(e.amps, t));
            break;
          case "capacitor": {
            const c = companion(e.farads, cap++);
            if (!c) break;
            conduct(idx(e.a), idx(e.b), c.g);
            inject(idx(e.b), idx(e.a), c.i);
            break;
          }
          case "diode": {
            const is = e.is ?? DIODE.is;
            const nvt = (e.n ?? DIODE.n) * THERMAL_VOLTS;
            const a = idx(e.anode);
            const k = idx(e.cathode);
            const v = (a >= 0 ? x[a]! : 0) - (k >= 0 ? x[k]! : 0);
            // Linear above the knee, so that a first guess far away does not overflow.
            const knee = nvt * Math.log(1 / is);
            const exp = Math.exp(Math.min(v, knee) / nvt);
            const g = (is * exp) / nvt + LEAK;
            const i = is * (exp - 1) + (v > knee ? g * (v - knee) : 0);
            conduct(a, k, g);
            inject(a, k, i - g * v);
            break;
          }
          case "source": {
            const row = N + src++;
            const p = idx(e.plus);
            const q = idx(e.minus);
            // Unknown: the current it delivers, out of its + terminal.
            if (p >= 0) {
              m[p]![row]! -= 1;
              m[row]![p]! += 1;
            }
            if (q >= 0) {
              m[q]![row]! += 1;
              m[row]![q]! -= 1;
            }
            m[row]![row]! += e.ohms ?? 0;
            m[row]![size]! += at(e.volts, t);
            break;
          }
        }
      }
      const next = solveLinear(m, size);
      let moved = 0;
      for (let k = 0; k < N; k++) moved = Math.max(moved, Math.abs(next[k]! - x[k]!));
      if (!this.elements.some((e) => e.kind === "diode")) {
        this.guess = next;
        return next;
      }
      // Newton's step, held to a tenth of a volt while it is far: a diode's exponential runs away.
      const f = moved > 0.1 && turn > 0 ? Math.max(0.1 / moved, 0.02) : 1;
      x = next.map((v, k) => x[k]! + f * (v - x[k]!)) as Float64Array;
      if (moved < 1e-9) {
        this.guess = x;
        return x;
      }
    }
    throw new Error("the diodes did not settle");
  }

  private solution(t: number, x: Float64Array): Solution {
    const N = this.nodes.size;
    return {
      t,
      volts: (node) => {
        if (node === GND) return 0;
        const k = this.nodes.get(node);
        if (k === undefined) throw new Error(`no node ${node}`);
        return x[k]!;
      },
      amps: (source) => {
        const k = this.sources.findIndex((s) => s.name === source);
        if (k < 0) throw new Error(`no source ${source}`);
        return x[N + k]!;
      },
    };
  }

  /** Long after everything settled, with the switches and sources as they are at `t`. */
  dc(t = 0): Solution {
    return this.solution(t, this.solve(t, () => null));
  }

  private capacitors() {
    return this.elements.filter((e) => e.kind === "capacitor");
  }

  /** The circuit in time, from t = 0, with each capacitor at its own start. One solution per step. */
  run(until: number, step: number): Solution[] {
    if (!(step > 0) || !(until > 0) || until / step > 200_000) throw new Error("a step that does not fit the time");
    const capacitors = this.capacitors();
    const caps: CapState[] = capacitors.map((c) => ({ volts: c.start ?? 0, amps: 0 }));
    const read = (x: Float64Array, node: string) => (node === GND ? 0 : (x[this.nodes.get(node) ?? 0] ?? 0));
    const restart = (t: number) => {
      const x = this.solve(t, (_, i) => ({ g: 1 / HOLD_OHMS, i: caps[i]!.volts / HOLD_OHMS }));
      capacitors.forEach((c, i) => {
        const s = caps[i]!;
        s.amps = (read(x, c.a) - read(x, c.b) - s.volts) / HOLD_OHMS;
      });
      return x;
    };
    /** Just before an instant: a step ends there, and what jumps at the instant itself comes after. */
    const eps = step * 1e-3;
    /** What jumps, not what slides: a switch, or a source that moves more than a tenth of a volt in `eps`. */
    const jumped = (t: number) =>
      this.elements.some((e) => {
        if (e.kind === "switch") return at(e.closed, t) !== at(e.closed, t - step);
        if (e.kind === "source") return typeof e.volts === "function" && Math.abs(e.volts(t) - e.volts(t - eps)) > 0.1;
        return e.kind === "current" && typeof e.amps === "function" && Math.abs(e.amps(t) - e.amps(t - eps)) > 1e-3;
      });
    const out = [this.solution(0, restart(0))];
    const n = Math.round(until / step);
    for (let k = 1; k <= n; k++) {
      const t = k * step;
      // First stage: trapezoidal, to γ of the step.
      const g = (farads: number) => (2 * farads) / (GAMMA * step);
      const half = this.solve(t - step + GAMMA * step, (farads, i) => ({ g: g(farads), i: g(farads) * caps[i]!.volts + caps[i]!.amps }));
      const middle = capacitors.map((c) => read(half, c.a) - read(half, c.b));
      // Second: backward differences over the start, the middle and the end.
      const past = (i: number) => (middle[i]! - (1 - GAMMA) ** 2 * caps[i]!.volts) / (GAMMA * (2 - GAMMA));
      const x = this.solve(t - eps, (farads, i) => ({ g: g(farads), i: g(farads) * past(i) }));
      capacitors.forEach((c, i) => {
        const v = read(x, c.a) - read(x, c.b);
        const amps = g(c.farads) * (v - past(i));
        caps[i]!.volts = v;
        caps[i]!.amps = amps;
      });
      out.push(this.solution(t, jumped(t) ? restart(t) : x));
    }
    return out;
  }
}

/** When a node first reaches a voltage going up, between two solutions (s); null: it never does. */
export function crossesUp(run: readonly Solution[], node: string, volts: number | ((s: Solution) => number), from = 0): number | null {
  const over = (s: Solution) => s.volts(node) - (typeof volts === "function" ? volts(s) : volts);
  for (let k = 0; k < run.length; k++) {
    const now = run[k]!;
    if (now.t < from || over(now) < 0) continue;
    const before = run[k - 1];
    if (!before || before.t < from || over(before) >= 0) return now.t;
    return before.t + ((now.t - before.t) * -over(before)) / (over(now) - over(before));
  }
  return null;
}
