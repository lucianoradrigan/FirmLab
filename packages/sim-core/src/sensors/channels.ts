// Etapa 17.2: what each register model measures, named as the sensor models name it (contract
// §5.4: "magnitudes"), and the raw registers a capture keeps next to each value. A model's
// magnitude is checked against this list (pack-schema validateSensorModel), and the engine turns
// a magnitude into the value the register model takes (setI2cValues's name: "ax", "celsius"…).

export interface SensorMagnitude {
  /** The model's name for it (acc_x, temp, mag_z). */
  readonly name: string;
  /** Its unit as the model writes it, and the other spellings taken. */
  readonly unit: string;
  readonly units?: readonly string[];
  /** The raw register it comes from (acc_x_raw, adc_temp). */
  readonly register: string;
  /** The name setI2cValues takes. */
  readonly key: string;
  /** The value the interface starts at, and a sensible slider range. */
  readonly initial: number;
  readonly min: number;
  readonly max: number;
}

export interface SensorChannelSet {
  readonly magnitudes: readonly SensorMagnitude[];
  /** Every raw register name a capture may keep (also the ones no magnitude maps to, like gas_range). */
  readonly registers: readonly string[];
  /** The register model takes a chip's calibration (calibracion/<chip>.json). */
  readonly calibrated: boolean;
}

const axes = (prefix: string, unit: string, units: readonly string[], key: string, initial: readonly number[], range: number) =>
  (["x", "y", "z"] as const).map(
    (a, i): SensorMagnitude => ({
      name: `${prefix}_${a}`,
      unit,
      units,
      register: `${prefix}_${a}_raw`,
      key: `${key}${a}`,
      initial: initial[i] ?? 0,
      min: -range,
      max: range,
    }),
  );

export const SENSOR_CHANNELS = {
  bmi270: {
    magnitudes: [...axes("acc", "g", [], "a", [0, 0, 1], 8), ...axes("gyr", "dps", ["°/s", "deg/s"], "g", [0, 0, 0], 500)],
    registers: ["acc_x_raw", "acc_y_raw", "acc_z_raw", "gyr_x_raw", "gyr_y_raw", "gyr_z_raw"],
    calibrated: false,
  },
  bme688: {
    magnitudes: [
      { name: "temp", unit: "°C", units: ["degC", "C"], register: "adc_temp", key: "celsius", initial: 22, min: -40, max: 85 },
      { name: "press", unit: "hPa", units: [], register: "adc_press", key: "hpa", initial: 1013.25, min: 300, max: 1100 },
      { name: "hum", unit: "%RH", units: ["%"], register: "adc_hum", key: "rh", initial: 45, min: 0, max: 100 },
      { name: "gas", unit: "ohm", units: ["Ω"], register: "adc_gas", key: "gas_ohm", initial: 50000, min: 1000, max: 500000 },
    ],
    registers: ["adc_temp", "adc_press", "adc_hum", "adc_gas", "gas_range"],
    calibrated: true,
  },
  bmm350: {
    magnitudes: [
      ...axes("mag", "uT", ["µT"], "m", [20, 0, -40], 200),
      { name: "temp", unit: "°C", units: ["degC", "C"], register: "temp_raw", key: "celsius", initial: 23, min: -40, max: 85 },
    ],
    registers: ["mag_x_raw", "mag_y_raw", "mag_z_raw", "temp_raw"],
    calibrated: true,
  },
} as const satisfies Readonly<Record<string, SensorChannelSet>>;

export type ModelledSensor = keyof typeof SENSOR_CHANNELS;
export const MODELLED_SENSORS = Object.keys(SENSOR_CHANNELS) as ModelledSensor[];

export const isModelledSensor = (id: string): id is ModelledSensor => id in SENSOR_CHANNELS;

/** The channels in the shape pack-schema's validation takes. */
export function channelMap(): ReadonlyMap<string, { magnitudes: readonly SensorMagnitude[]; registers: readonly string[]; calibrated: boolean }> {
  return new Map(Object.entries(SENSOR_CHANNELS));
}
