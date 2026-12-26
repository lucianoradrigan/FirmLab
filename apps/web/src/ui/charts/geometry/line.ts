// Línea P: a line chart's arithmetic: a value at an instant, and few enough points to draw.

export type XY = readonly [number, number];

/** The line's value at x (straight between its points), or null outside it. */
export function valueAt(points: readonly XY[], x: number): number | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || x < first[0] || x > last[0]) return null;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((points[mid]?.[0] ?? 0) <= x) lo = mid;
    else hi = mid;
  }
  const a = points[lo] ?? first;
  const b = points[hi] ?? last;
  // On a step (two points at the same x), the later value.
  if (b[0] <= x) return b[1];
  return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}

/** At most two points per bucket, the lowest and the highest: a peak is never lost. */
export function thin(points: readonly XY[], buckets: number): readonly XY[] {
  if (points.length <= buckets * 2) return points;
  const out: XY[] = [];
  const size = points.length / buckets;
  for (let i = 0; i < buckets; i++) {
    const part = points.slice(Math.floor(i * size), Math.floor((i + 1) * size));
    let low = part[0];
    let high = part[0];
    for (const p of part) {
      if (low && p[1] < low[1]) low = p;
      if (high && p[1] > high[1]) high = p;
    }
    if (low && high) out.push(...(low === high ? [low] : low[0] < high[0] ? [low, high] : [high, low]));
  }
  const first = points[0];
  const last = points.at(-1);
  if (first && out[0] !== first) out.unshift(first);
  if (last && out.at(-1) !== last) out.push(last);
  return out;
}
