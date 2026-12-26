// Línea P, P5.7: Qi up to 5 W: transmitter → coils → receiver (BQ51013B) → charger → cell. The 93 %
// of its sheet is the peak of the receiver's own AC-to-DC stage; figure 7-2 of the same sheet has the
// whole way from the transmitter's DC input, near 75 % at best and 45 % at 1 W. What moving the coil
// or a piece of metal does is ILLUSTRATIVE, and the page says so.

import { curve } from "./charger.ts";

/** The receiver's own stage, at its peak (page 1). */
export const RECEIVER_PEAK = 0.93;
/** From the transmitter's DC input to the rectifier's output, by the watts that come out (read off figure 7-2). */
export const systemEfficiency = curve([[0.25, 0.18], [0.5, 0.28], [0.75, 0.41], [1, 0.45], [1.25, 0.54], [1.5, 0.6], [2, 0.66], [2.5, 0.73], [3, 0.74], [3.5, 0.76], [4, 0.755], [5, 0.745]]);

export interface QiOptions {
  /** What the receiver gives at its 5 V output, W, at most 5. */
  readonly outW: number;
  /** Between the centres of the coils, mm. */
  readonly offsetMm: number;
  /** A piece of metal between them. */
  readonly metal: boolean;
  /** The linear charger after it, and the cell. */
  readonly cellV: number;
}
export type QiStop = "far" | "metal" | null;
export interface QiChain {
  readonly stop: QiStop;
  /** Watts into the transmitter, to the metal, out of the receiver, into the cell. */
  readonly inW: number;
  readonly metalW: number;
  readonly outW: number;
  readonly cellW: number;
  readonly cellA: number;
  readonly linkFactor: number;
  readonly total: number;
}
/** Beyond this offset the pair no longer starts (illustrative). */
export const MAX_OFFSET_MM = 12;
/** The coupling left at an offset (illustrative). */
export const linkFactor = (offsetMm: number): number => Math.exp(-((offsetMm / 11) ** 2));

export function qiChain(o: QiOptions): QiChain {
  const link = linkFactor(o.offsetMm);
  const none = { inW: 0, metalW: 0, outW: 0, cellW: 0, cellA: 0, linkFactor: link, total: 0 };
  if (o.offsetMm > MAX_OFFSET_MM) return { stop: "far", ...none };
  const outW = Math.min(5, o.outW);
  const clean = outW / (systemEfficiency(outW) * link);
  // Illustrative: metal takes a tenth of what is sent; a transmitter that detects it (FOD) stops.
  if (o.metal) return { stop: "metal", ...none, metalW: clean * 0.1 };
  const cellA = outW / 5;
  const cellW = cellA * Math.min(5, o.cellV);
  return { stop: null, inW: clean, metalW: 0, outW, cellW, cellA, linkFactor: link, total: cellW / clean };
}
