import { RegisterDevice } from "./i2c.ts";

// Etapa 13.7: the sensor models, written once for every engine. A model is described by what
// the student changes in the interface (a voltage, a level, an acceleration) and turns that
// into what the firmware sees: a pin's input, or an I²C device's registers. The engines apply
// them through their own adapters (avr8js today; docs/emulacion.md for the others).

/** What the student sets for one part, in the part's own units. */
export type SensorModel =
  | { readonly kind: "analog"; readonly pin: string; readonly volts: number }
  | { readonly kind: "digital-in"; readonly pin: string; readonly level: 0 | 1 }
  | { readonly kind: "i2c-registers"; readonly device: RegisterDevice };

/** How an engine takes a model: a pin input for the first two kinds, a device on its I²C bus for the last. */
export interface SensorSink {
  setInput(pin: string, value: number): void;
  attachI2c?(device: RegisterDevice): void;
}

/** Applies a model to an engine; false when that engine cannot take it (no I²C bus yet). */
export function applySensor(sink: SensorSink, model: SensorModel): boolean {
  switch (model.kind) {
    case "analog":
      sink.setInput(model.pin, model.volts);
      return true;
    case "digital-in":
      sink.setInput(model.pin, model.level);
      return true;
    case "i2c-registers":
      if (!sink.attachI2c) return false;
      sink.attachI2c(model.device);
      return true;
  }
}

/**
 * The MPU-6050 as its register map describes it (InvenSense RM-MPU-6000A-00): WHO_AM_I (0x75)
 * reads 0x68 (4.32); PWR_MGMT_1 (0x6B) resets to 0x40, asleep (section 3 and 4.30);
 * ACCEL_XOUT_H…ACCEL_ZOUT_L (0x3B–0x40) hold the acceleration, high byte first (4.18), at
 * 16384 LSB/g in the ±2 g range (AFS_SEL = 0, the reset value; product specification 6.2).
 * Asleep, it does not update its measurements: the model reads 0 until the firmware wakes it.
 */
export class Mpu6050 extends RegisterDevice {
  static readonly WHO_AM_I = 0x75;
  static readonly PWR_MGMT_1 = 0x6b;
  static readonly ACCEL_XOUT_H = 0x3b;
  static readonly LSB_PER_G = 16384;
  private accel: readonly [number, number, number] = [0, 0, 1];

  constructor(address: 0x68 | 0x69 = 0x68) {
    super(address, { [Mpu6050.WHO_AM_I]: 0x68, [Mpu6050.PWR_MGMT_1]: 0x40 });
  }

  /** The acceleration on each axis, in g (lying flat: 0, 0, 1). */
  setAccel(x: number, y: number, z: number): void {
    this.accel = [x, y, z];
    this.refresh();
  }

  get asleep(): boolean {
    return (this.peek(Mpu6050.PWR_MGMT_1) & 0x40) !== 0;
  }

  protected override onWrite(reg: number): void {
    if (reg === Mpu6050.PWR_MGMT_1) this.refresh();
  }

  private refresh(): void {
    this.accel.forEach((g, axis) => this.poke16(Mpu6050.ACCEL_XOUT_H + axis * 2, this.asleep ? 0 : g * Mpu6050.LSB_PER_G));
  }
}

/**
 * The BME280's identity only: register 0xD0 ("id") reads 0x60 (BST-BME280-DS002, 5.4.1). Its
 * measurements need the calibration words and compensation formulas (4.2.3, 8.1): not modelled
 * yet, so a driver finds the chip but reads no weather. Renode's own BME280 model covers ST-25.
 */
export class Bme280Id extends RegisterDevice {
  static readonly ID = 0xd0;
  constructor(address: 0x76 | 0x77 = 0x76) {
    super(address, { [Bme280Id.ID]: 0x60 });
  }
}
