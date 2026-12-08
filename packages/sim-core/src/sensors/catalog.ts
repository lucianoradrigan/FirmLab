import type { RegisterDevice } from "./i2c.ts";
import { Bme280Id, Mpu6050, Tmp102 } from "./models.ts";

// Etapa 14.3 / 14.6: the I²C models an engine can be asked for by name (the protocol's "i2c"
// message), and the values the interface may set on each, in the part's own units.

export const I2C_MODELS = ["mpu6050", "bme280", "tmp102"] as const;
export type I2cModelName = (typeof I2C_MODELS)[number];

/** A new model at an address, or null when the address is not one the part can take. */
export function i2cModel(name: I2cModelName, address: number): RegisterDevice | null {
  switch (name) {
    case "mpu6050":
      return address === 0x68 || address === 0x69 ? new Mpu6050(address) : null;
    case "bme280":
      return address === 0x76 || address === 0x77 ? new Bme280Id(address) : null;
    case "tmp102":
      return address >= 0x48 && address <= 0x4b ? new Tmp102(address as 0x48) : null;
  }
}

/**
 * Sets what the student chose: "ax", "ay", "az" (g) on an MPU-6050, "celsius" on a TMP102. The
 * BME280 model is its identity only: it takes no values. Unknown names are ignored.
 */
export function setI2cValues(device: RegisterDevice, values: Readonly<Record<string, number>>): void {
  if (device instanceof Mpu6050 && ("ax" in values || "ay" in values || "az" in values)) {
    const [x, y, z] = device.accelG();
    device.setAccel(values["ax"] ?? x, values["ay"] ?? y, values["az"] ?? z);
  } else if (device instanceof Tmp102 && values["celsius"] !== undefined) {
    device.setTemperature(values["celsius"]);
  }
}
