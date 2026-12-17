// The power calculator (#/boards/power): the average current of a repeating cycle and what it means
// for a battery, as the firmware handbook's chapter 54.2 does it by hand: I = Σ Iᵢ·tᵢ / Σ tᵢ, then
// capacity / I. Pure arithmetic over figures cited from datasheets; no React, no invented currents.

/** A datasheet current: the typical value when the document gives one, else its maximum. */
export interface Figure {
  readonly ma: number;
  /** True when only a maximum is published: the estimate is then on the safe (high) side. */
  readonly isMax: boolean;
}

export function figureOf(c: { readonly typ?: number; readonly max?: number }): Figure | undefined {
  if (c.typ !== undefined) return { ma: c.typ, isMax: false };
  if (c.max !== undefined) return { ma: c.max, isMax: true };
  return undefined;
}

/** One stretch of the chip's cycle: a power mode held for some seconds. */
export interface Phase {
  readonly ma: number;
  readonly seconds: number;
}

/** A part that works part of the cycle and rests the rest (a sensor measuring, then sleeping). */
export interface Load {
  readonly activeMa: number;
  readonly restMa: number;
  /** Seconds active in each cycle; more than the cycle counts as the whole cycle. */
  readonly activeSeconds: number;
}

export interface Budget {
  readonly cycleSeconds: number;
  /** The chip's average over the cycle. */
  readonly chipMa: number;
  /** Each load's average over the cycle, in the order given. */
  readonly loadsMa: readonly number[];
  /** A constant draw the student adds (LEDs, a regulator's quiescent current). */
  readonly extraMa: number;
  readonly totalMa: number;
}

const ok = (n: number) => Number.isFinite(n) && n >= 0;

/** The cycle's average current; null when the cycle has no time in it. */
export function budget(phases: readonly Phase[], loads: readonly Load[], extraMa = 0): Budget | null {
  const used = phases.filter((p) => ok(p.seconds) && ok(p.ma));
  const cycleSeconds = used.reduce((s, p) => s + p.seconds, 0);
  if (!(cycleSeconds > 0)) return null;
  const chipMa = used.reduce((s, p) => s + p.ma * p.seconds, 0) / cycleSeconds;
  const loadsMa = loads.map((l) => {
    const active = Math.min(Math.max(ok(l.activeSeconds) ? l.activeSeconds : 0, 0), cycleSeconds);
    return (l.activeMa * active + l.restMa * (cycleSeconds - active)) / cycleSeconds;
  });
  const extra = ok(extraMa) ? extraMa : 0;
  const totalMa = chipMa + loadsMa.reduce((s, v) => s + v, 0) + extra;
  return { cycleSeconds, chipMa, loadsMa, extraMa: extra, totalMa };
}

/** Hours a battery of `capacityMah` lasts at `averageMa`, in the idealised division (no losses). */
export function batteryHours(capacityMah: number, averageMa: number): number | null {
  if (!(capacityMah > 0) || !(averageMa > 0)) return null;
  return capacityMah / averageMa;
}

/** A duration in the unit that reads best: hours up to two days, days up to a year, then years. */
export function spanOf(hours: number): { value: number; unit: "h" | "d" | "y" } {
  if (hours < 48) return { value: hours, unit: "h" };
  if (hours < 24 * 365) return { value: hours / 24, unit: "d" };
  return { value: hours / (24 * 365), unit: "y" };
}

/** Each part's share of the total, 0–1, for the bar under the result. */
export function shares(b: Budget): { chip: number; loads: readonly number[]; extra: number } {
  const of = (v: number) => (b.totalMa > 0 ? v / b.totalMa : 0);
  return { chip: of(b.chipMa), loads: b.loadsMa.map(of), extra: of(b.extraMa) };
}

/**
 * The mode an example cycle rests in: the lowest current that still keeps something on (a timer, the
 * RTC) to wake the chip; "power off" keeps nothing on and a program cannot come back from it.
 */
export function restingMode<M extends { readonly ma: number; readonly keepsOn: readonly unknown[] }>(modes: readonly M[]): M | undefined {
  const pick = (list: readonly M[]) => list.reduce<M | undefined>((a, b) => (!a || b.ma < a.ma ? b : a), undefined);
  return pick(modes.filter((m) => m.keepsOn.length > 0)) ?? pick(modes);
}

/** Decimals that read well for a figure: two below 10, one below 100, none above. */
export const digitsFor = (v: number): number => (v < 10 ? 2 : v < 100 ? 1 : 0);
