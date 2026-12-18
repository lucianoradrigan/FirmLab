// The sensor models shared by every engine (Etapa 13.7).
export { type I2cBusOptions, type I2cDevice, I2cBus, type I2cTransaction, RegisterDevice } from "./i2c.ts";
// Etapa 18.3: time in the register models.
export {
  type Clock,
  type DeviceTiming,
  deviceTimingFromFile,
  ExternalClock,
  I2C_BYTE_BITS,
  I2C_START_ADDRESS_BITS,
  I2C_STOP_BITS,
  i2cBitsUs,
  MEASURED_TIMING,
  SimClock,
  type TimingContext,
  timingContext,
  type TimingFileLike,
  type TimingMode,
  TIMING_MODES,
  type TimingOptions,
  type TimingStepSpec,
} from "./timing.ts";
export { applySensor, Bma530Id, Bme280Id, Mpu6050, type SensorModel, type SensorSink, Tmp102 } from "./models.ts";
export { Mcp3008, type SpiDevice } from "./spi.ts";
export { I2C_MODELS, type I2cModelName, i2cModel, setI2cValues } from "./catalog.ts";
// Etapa 16.3: the sensors of the block library (packs/blocks).
export {
  BME688_CALIBRATION,
  BME688_CALIBRATION_REGISTERS,
  Bme688,
  type Bme688Calibration,
  type Bme688Raw,
  bme688CalibrationFromCoefficients,
  bme688CalibrationFromRegisters,
  bme688Gas,
  bme688Humidity,
  bme688Pressure,
  bme688Temperature,
} from "./bme688.ts";
export { BMI270_CONFIG_FNV1A, Bmi270, type Bmi270InitProblem } from "./bmi270.ts";
export { Bmm350, type Bmm350Coefficients, bmm350CoefficientRecord, bmm350Coefficients, bmm350Compensate, bmm350Raw } from "./bmm350.ts";
export { Fxl6408 } from "./fxl6408.ts";
// Etapa 17.2–17.3: the sensor models (packs/components/<sensor>/models), their engine and statistics.
export { channelMap, isModelledSensor, MODELLED_SENSORS, type ModelledSensor, SENSOR_CHANNELS, type SensorChannelSet, type SensorMagnitude } from "./channels.ts";
export {
  interpolate,
  type ModelEngineOptions,
  type ModelMagnitudeSpec,
  type ModelReading,
  type ModelSpec,
  modelScenario,
  type NoiseSpec,
  readCsvColumns,
  replayColumnOf,
  responseAt,
  type ResponseSpec,
  SCENARIO_EVENTS,
  SensorModelEngine,
} from "./model-engine.ts";
export { applyCalibration, applyI2cExtras, decodeCrudo, applyReading, type CalibrationLike, type I2cExtras, readingValues } from "./model-binding.ts";
export { allanDeviation, errors, lag1, mean, seededGaussian, seededRandom, standardDeviation } from "./stats.ts";
export { ALLAN_MIN_S, fitNoise, fitResponse, fitTable, holdout, type Holdout, type MagnitudeMetrics, metricsOf, pick, predict, rateOf, responseStart, type Verdict, verdictOf, worstVerdict } from "./fit.ts";
