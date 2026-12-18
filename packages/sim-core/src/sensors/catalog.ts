import type { RegisterDevice } from "./i2c.ts";
import { Bme688 } from "./bme688.ts";
import { Bmi270 } from "./bmi270.ts";
import { Bmm350 } from "./bmm350.ts";
import { Fxl6408 } from "./fxl6408.ts";
import { Bma530Id, Bme280Id, Mpu6050, Tmp102 } from "./models.ts";

// Etapa 14.3 / 14.6: the I²C models an engine can be asked for by name (the protocol's "i2c"
// message), and the values the interface may set on each, in the part's own units.

export const I2C_MODELS = ["mpu6050", "bme280", "tmp102", "bme688", "bmi270", "bmm350", "fxl6408", "bma530"] as const;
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
    // Etapa 16.3
    case "bme688":
      return address === 0x76 || address === 0x77 ? new Bme688(address) : null;
    case "bmi270":
      return address === 0x68 || address === 0x69 ? new Bmi270(address) : null;
    case "bmm350":
      return address === 0x14 || address === 0x15 ? new Bmm350(address) : null;
    case "fxl6408":
      return address === 0x43 || address === 0x44 ? new Fxl6408(address) : null;
    // Etapa 21.5: identity only.
    case "bma530":
      return address === 0x18 || address === 0x19 ? new Bma530Id(address) : null;
  }
}

/**
 * Sets what the student chose: "ax", "ay", "az" (g) on an MPU-6050, "celsius" on a TMP102. The
 * BME280 model is its identity only: it takes no values. Etapa 16.3: "celsius", "hpa", "rh",
 * "gas_ohm" on a BME688; "ax"…"gz" (g, °/s) on a BMI270; "mx", "my", "mz" (µT) and "celsius" on
 * a BMM350; "in0"…"in7" (0 or 1) on an FXL6408. Unknown names are ignored.
 */
export function setI2cValues(device: RegisterDevice, values: Readonly<Record<string, number>>): void {
  if (device instanceof Mpu6050 && ("ax" in values || "ay" in values || "az" in values)) {
    const [x, y, z] = device.accelG();
    device.setAccel(values["ax"] ?? x, values["ay"] ?? y, values["az"] ?? z);
  } else if (device instanceof Tmp102 && values["celsius"] !== undefined) {
    device.setTemperature(values["celsius"]);
  } else if (device instanceof Bme688) {
    device.setEnvironment({ celsius: values["celsius"], hpa: values["hpa"], rh: values["rh"], gasOhm: values["gas_ohm"] });
  } else if (device instanceof Bmi270) {
    device.setMotion(values);
  } else if (device instanceof Bmm350) {
    device.setField(values);
  } else if (device instanceof Fxl6408) {
    for (let pin = 0; pin < 8; pin++) {
      const v = values[`in${pin}`];
      if (v !== undefined) device.setInput(pin, v ? 1 : 0);
    }
  }
}
