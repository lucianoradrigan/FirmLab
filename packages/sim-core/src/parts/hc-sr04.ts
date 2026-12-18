// Etapa 23.2: an HC-SR04. After a high of at least 10 µs on TRIG it sends eight 40 kHz cycles and
// raises ECHO for as long as the sound takes to go and come back: 58 µs per cm (Elecfreaks sheet,
// Timing diagram); range 2 cm to 4 m (Electric Parameter). Out of range the echo lasts what 4 m
// would here (modules differ: «por verificar»). The 200 µs before ECHO rises is the burst itself.
export const HCSR04 = { minTrigUs: 10, burstUs: 200, usPerCm: 58, minCm: 2, maxCm: 400 } as const;

export interface EchoPulse {
  /** When ECHO rises and falls, µs after TRIG's fall. */
  readonly riseUs: number;
  readonly fallUs: number;
  readonly cm: number;
  readonly outOfRange: boolean;
}

/** The echo for a trigger pulse of `trigUs` with an object at `distanceCm`; null if TRIG was too short. */
export function echoFor(trigUs: number, distanceCm: number): EchoPulse | null {
  if (trigUs < HCSR04.minTrigUs) return null;
  const outOfRange = distanceCm < HCSR04.minCm || distanceCm > HCSR04.maxCm;
  const cm = Math.max(HCSR04.minCm, Math.min(HCSR04.maxCm, distanceCm));
  const riseUs = HCSR04.burstUs;
  return { riseUs, fallUs: riseUs + cm * HCSR04.usPerCm, cm, outOfRange };
}

/** The distance a program should compute from an echo of `us` (what the lab checks against). */
export const cmFromEcho = (us: number): number => us / HCSR04.usPerCm;
