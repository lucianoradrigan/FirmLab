// The sensor models shared by every engine (Etapa 13.7).
export { type I2cDevice, I2cBus, RegisterDevice } from "./i2c.ts";
export { applySensor, Bme280Id, Mpu6050, type SensorModel, type SensorSink } from "./models.ts";
