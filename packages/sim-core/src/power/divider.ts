// Línea P, P5.1: a battery read by an ADC pin. The ESP32-S3 measures 0…2900 mV at its widest range,
// ±50 mV after calibration (ESP32-S3 Series Datasheet, table 5-6), and an ADC pin must not sit
// between 1.4 and 2.0 V in the first 5 ms after EN rises (Espressif's schematic checklist).

export interface Divider {
  /** To the battery and to ground, ohms. */
  readonly top: number;
  readonly bottom: number;
  readonly farads: number;
  /** A transistor that connects it only to measure. */
  readonly switched: boolean;
}
export const ADC = { maxV: 2.9, errorV: 0.05, trap: [1.4, 2.0], trapS: 0.005, bits: 12 } as const;

export const pinVolts = (d: Divider, v: number): number => (v * d.bottom) / (d.top + d.bottom);
export const dividerAmps = (d: Divider, v: number): number => v / (d.top + d.bottom);
export const tau = (d: Divider): number => ((d.top * d.bottom) / (d.top + d.bottom)) * d.farads;
/** The ADC's error, as the battery sees it. */
export const batteryError = (d: Divider): number => (ADC.errorV * (d.top + d.bottom)) / d.bottom;
/** How long to wait after connecting it, s: seven time constants leave under 0.1 %. */
export const settleS = (d: Divider): number => 7 * tau(d);

export type DividerFinding = "too-high" | "boot-trap" | "drains" | "slow" | "coarse";
/** What is wrong with a divider for a pack between `min` and `max` volts. */
export function reviewDivider(d: Divider, min: number, max: number): DividerFinding[] {
  const out: DividerFinding[] = [];
  if (pinVolts(d, max) > ADC.maxV + 1e-9) out.push("too-high");
  // Switched off, the pin rests at ground: out of the band.
  if (!d.switched && pinVolts(d, min) < ADC.trap[1] && pinVolts(d, max) > ADC.trap[0]) out.push("boot-trap");
  // Over 10 µA is more than the module itself takes in deep sleep.
  if (!d.switched && dividerAmps(d, max) > 10e-6) out.push("drains");
  if (d.farads > 0 && settleS(d) > 0.1) out.push("slow");
  if (pinVolts(d, max) < ADC.maxV / 2) out.push("coarse");
  return out;
}

/** The pin after connecting a switched divider at t = 0. */
export const settling = (d: Divider, v: number, t: number): number => pinVolts(d, v) * (1 - Math.exp(-t / Math.max(tau(d), 1e-12)));
