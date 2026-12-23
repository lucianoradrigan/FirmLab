/** "35 cm", "12.5 m", "1.2 km": a distance, short. */
export function distanceText(m: number): string {
  if (m < 1) return `${Math.round(m * 100)} cm`;
  if (m < 1000) return `${Number(m.toFixed(m < 100 ? 1 : 0))} m`;
  return `${Number((m / 1000).toFixed(m < 100_000 ? 1 : 0))} km`;
}
/** "0.4 ms", "1.48 s": a time on the air. */
export const airText = (us: number): string => (us < 1e6 ? `${Number((us / 1000).toFixed(us < 10_000 ? 2 : 1))} ms` : `${(us / 1e6).toFixed(2)} s`);
