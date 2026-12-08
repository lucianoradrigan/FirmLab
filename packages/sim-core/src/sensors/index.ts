// The sensor models shared by every engine (Etapa 13.7).
export { type I2cDevice, I2cBus, RegisterDevice } from "./i2c.ts";
export { applySensor, Bme280Id, Mpu6050, type SensorModel, type SensorSink, Tmp102 } from "./models.ts";
export { Mcp3008, type SpiDevice } from "./spi.ts";
export { I2C_MODELS, type I2cModelName, i2cModel, setI2cValues } from "./catalog.ts";
