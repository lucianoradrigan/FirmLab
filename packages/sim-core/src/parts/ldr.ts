// Etapa 23.2: a light-dependent resistor in a divider (LDR from VCC to the pin, a fixed resistor
// from the pin to GND): more light, lower resistance, higher voltage. The curve is the usual CdS one,
// R = R10 · (lux / 10)^(−γ), with the GL5528 class figures (about 10 kΩ at 10 lux, γ 0.7, at least
// 1 MΩ in the dark). Its sheet is «por verificar» (packs/components/ldr): the precision is low.
export interface LdrSpec {
  readonly r10Ohm: number;
  readonly gamma: number;
  readonly darkOhm: number;
}

export const GL5528: LdrSpec = { r10Ohm: 10_000, gamma: 0.7, darkOhm: 1_000_000 };

export function ldrOhms(lux: number, spec: LdrSpec = GL5528): number {
  if (lux <= 0) return spec.darkOhm;
  return Math.min(spec.darkOhm, spec.r10Ohm * (lux / 10) ** -spec.gamma);
}

/** The divider's voltage at the pin, for `vcc` and the fixed resistor `fixedOhm`. */
export function ldrVolts(lux: number, vcc: number, fixedOhm = 10_000, spec: LdrSpec = GL5528): number {
  const r = ldrOhms(lux, spec);
  return (vcc * fixedOhm) / (fixedOhm + r);
}

/** The light that gives `volts` (the inverse), for a readout next to the ADC value. */
export function luxFromVolts(volts: number, vcc: number, fixedOhm = 10_000, spec: LdrSpec = GL5528): number {
  if (volts <= 0) return 0;
  if (volts >= vcc) return Infinity;
  const r = (fixedOhm * (vcc - volts)) / volts;
  if (r >= spec.darkOhm) return 0;
  return 10 * (r / spec.r10Ohm) ** (-1 / spec.gamma);
}
