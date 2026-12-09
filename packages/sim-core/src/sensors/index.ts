// The sensor models shared by every engine (Etapa 13.7).
export { type I2cDevice, I2cBus, RegisterDevice } from "./i2c.ts";
export { applySensor, Bme280Id, Mpu6050, type SensorModel, type SensorSink, Tmp102 } from "./models.ts";
export { Mcp3008, type SpiDevice } from "./spi.ts";
export { I2C_MODELS, type I2cModelName, i2cModel, setI2cValues } from "./catalog.ts";
// Etapa 16.3: the sensors of the block library (packs/blocks).
export { BME688_CALIBRATION, Bme688, bme688Gas, bme688Humidity, bme688Pressure, bme688Temperature } from "./bme688.ts";
export { BMI270_CONFIG_FNV1A, Bmi270, type Bmi270InitProblem } from "./bmi270.ts";
export { Bmm350 } from "./bmm350.ts";
export { Fxl6408 } from "./fxl6408.ts";
