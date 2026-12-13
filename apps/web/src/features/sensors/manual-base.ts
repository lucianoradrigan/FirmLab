import { type ModelledSensor, SENSOR_CHANNELS } from "@firmlab/sim-core/sensors";

/**
 * The manual values as a model's base, by magnitude: every magnitude at its usual value, and the
 * one the panel's slider sets (named as setI2cValues names it: "celsius") at the slider's value.
 */
export function manualBase(sensor: ModelledSensor, key: string, value: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of SENSOR_CHANNELS[sensor].magnitudes) out[m.name] = m.key === key ? value : m.initial;
  return out;
}
