import { type Sample, type StepMetrics, stepMetrics } from "@firmlab/sim-core/systems";
import type { TimeRow } from "./TimeChart";

/** The response to a new target is followed this long, s; afterwards its numbers stay as they were. */
const FOLLOW_S = 60;

/**
 * The rows since the last new target (`v[0]`), kept apart from the chart's: the chart forgets after a
 * few seconds, and without the start of the step its overshoot would be measured from the target itself.
 */
export function followStep(step: readonly TimeRow[], row: TimeRow): readonly TimeRow[] {
  const first = step[0];
  if (!first || row.v[0] !== first.v[0] || row.t < step[step.length - 1]!.t) return [row];
  return row.t - first.t > FOLLOW_S ? step : [...step, row];
}

/** What the response says about itself; its error now comes from the rows on the chart. */
export function responseOf(step: readonly TimeRow[], chart: readonly TimeRow[]): StepMetrics | null {
  const first = step[0];
  if (!first) return null;
  const target = first.v[0] ?? 0;
  const samples = (rows: readonly TimeRow[]): Sample[] => rows.map((r) => ({ t: r.t, value: r.v[1] ?? 0 }));
  const m = stepMetrics(samples(step), first.v[1] ?? 0, target);
  if (!m) return null;
  const now = samples(chart.filter((r) => r.t >= first.t));
  const tail = now.slice(-Math.max(1, Math.ceil(now.length / 5)));
  return tail.length ? { ...m, finalError: target - tail.reduce((a, s) => a + s.value, 0) / tail.length } : m;
}
