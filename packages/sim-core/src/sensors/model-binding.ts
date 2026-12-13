import { Bme688, bme688CalibrationFromCoefficients, bme688CalibrationFromRegisters } from "./bme688.ts";
import { setI2cValues } from "./catalog.ts";
import { Bmm350 } from "./bmm350.ts";
import { isModelledSensor, SENSOR_CHANNELS } from "./channels.ts";
import type { RegisterDevice } from "./i2c.ts";
import type { ModelReading } from "./model-engine.ts";

// Etapa 17.3: a model's output into a register model. The values (in each magnitude's unit) go
// through setI2cValues, as the interface's sliders do; when the model brings the chip's
// calibration, the register model takes it (the driver then reads the chip's NVM or OTP), and a
// replay that kept the raw registers serves them unchanged: the driver reads what the chip gave.

/** A chip's calibration file (pack-schema CalibrationSchema), structurally. */
export interface CalibrationLike {
  readonly registros?: Readonly<Record<string, number>> | undefined;
  readonly otp?: readonly number[] | undefined;
  readonly coeficientes?: Readonly<Record<string, number>> | undefined;
}

/** Puts a chip's calibration into its register model; false when this model takes none. */
export function applyCalibration(device: RegisterDevice, calibration: CalibrationLike): boolean {
  if (device instanceof Bme688) {
    if (calibration.registros) {
      const bytes: Record<number, number> = {};
      for (const [reg, v] of Object.entries(calibration.registros)) bytes[Number.parseInt(reg, 16)] = v;
      device.setCalibration(bme688CalibrationFromRegisters(bytes));
      return true;
    }
    if (calibration.coeficientes) {
      device.setCalibration(bme688CalibrationFromCoefficients(calibration.coeficientes));
      return true;
    }
    return false;
  }
  if (device instanceof Bmm350 && calibration.otp) {
    device.setOtp(calibration.otp);
    return true;
  }
  return false;
}

/**
 * What an engine's "i2c" message may bring besides the values (Etapa 17.3): the chip's
 * calibration, applied once, and the capture's raw registers (null goes back to the values).
 */
export interface I2cExtras {
  readonly raw?: Readonly<Record<string, number>> | null | undefined;
  readonly calibration?: CalibrationLike | undefined;
}

export function applyI2cExtras(device: RegisterDevice, extras: I2cExtras): void {
  if (extras.calibration) applyCalibration(device, extras.calibration);
  if (extras.raw === undefined) return;
  const raw = extras.raw;
  if (device instanceof Bme688) device.setRaw(raw && ["adc_temp", "adc_press", "adc_hum"].some((k) => raw[k] !== undefined) ? raw : null);
  else if (device instanceof Bmm350) device.setRaw(raw && ["mag_x_raw", "mag_y_raw", "mag_z_raw"].some((k) => raw[k] !== undefined) ? raw : null);
}

/**
 * One reading into the register model. `raw`: serve the capture's raw registers when it has
 * them; only right when the register model has that chip's calibration, so the caller decides.
 */
export function applyReading(device: RegisterDevice, sensor: string, reading: ModelReading, options: { raw: boolean }): void {
  if (!isModelledSensor(sensor)) return;
  setI2cValues(device, readingValues(sensor, reading));
  applyI2cExtras(device, { raw: options.raw ? reading.raw : null });
}

/** A reading as an "i2c" message's values: each magnitude under the name setI2cValues takes. */
export function readingValues(sensor: string, reading: ModelReading): Record<string, number> {
  const values: Record<string, number> = {};
  if (!isModelledSensor(sensor)) return values;
  for (const m of SENSOR_CHANNELS[sensor].magnitudes) {
    const v = reading.values[m.name];
    if (v !== undefined && Number.isFinite(v)) values[m.key] = v;
  }
  return values;
}
