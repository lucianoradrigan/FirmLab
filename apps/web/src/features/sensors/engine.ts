// Etapa 17.4: a sensor model running in the page. The engine and its data come from sim-core and
// the model registry; this file only joins them: a replay's CSV is fetched when it is chosen.
import { SensorModelEngine } from "@firmlab/sim-core/sensors";
import type { LoadedSensorModel } from "@/platform/sensor-model-registry";

/** The seed a run uses unless a guided step fixes one: the same model gives the same run. */
export const DEFAULT_SEED = 1;

export async function startEngine(loaded: LoadedSensorModel, seed = DEFAULT_SEED): Promise<SensorModelEngine> {
  const csv = loaded.loadCsv ? await loaded.loadCsv() : undefined;
  return new SensorModelEngine(loaded.model, { seed, ...(csv === undefined ? {} : { csv }) });
}

/** The calibration an engine's register model takes, in the shape of the protocol's i2c message. */
export function calibrationOf(loaded: LoadedSensorModel): { registros?: Record<string, number>; otp?: number[]; coeficientes?: Record<string, number> } | undefined {
  const c = loaded.calibration;
  if (!c) return undefined;
  return {
    ...(c.registros ? { registros: { ...c.registros } } : {}),
    ...(c.otp ? { otp: [...c.otp] } : {}),
    ...(c.coeficientes ? { coeficientes: { ...c.coeficientes } } : {}),
  };
}
