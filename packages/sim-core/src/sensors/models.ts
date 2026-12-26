import type { PowerSpan } from "../power.ts";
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
 * Línea T, T2d.9: the gyroscope too, GYRO_XOUT_H…GYRO_ZOUT_L (0x43–0x48, 4.20), 131 LSB/(°/s) at ±250 °/s
 * (specification 6.1), and the ranges of GYRO_CONFIG (0x1B) and ACCEL_CONFIG (0x1C), bits 4:3.
 */
export class Mpu6050 extends RegisterDevice {
  static readonly WHO_AM_I = 0x75;
  static readonly PWR_MGMT_1 = 0x6b;
  static readonly ACCEL_XOUT_H = 0x3b;
  static readonly GYRO_XOUT_H = 0x43;
  static readonly GYRO_CONFIG = 0x1b;
  static readonly ACCEL_CONFIG = 0x1c;
  static readonly LSB_PER_G = 16384;
  static readonly LSB_PER_DPS = 131;
  private gyro: readonly [number, number, number] = [0, 0, 0];
  private accel: readonly [number, number, number] = [0, 0, 1];
  readonly powerModel = "mpu6050";

  constructor(address: 0x68 | 0x69 = 0x68) {
    super(address, { [Mpu6050.WHO_AM_I]: 0x68, [Mpu6050.PWR_MGMT_1]: 0x40 });
  }

  /** The acceleration on each axis, in g (lying flat: 0, 0, 1). */
  setAccel(x: number, y: number, z: number): void {
    this.accel = [x, y, z];
    this.refresh();
  }

  /** Acceleration (g) and rotation (°/s) on each axis at once. */
  setMotion(accel: readonly [number, number, number], gyro: readonly [number, number, number]): void {
    this.accel = accel;
    this.gyro = gyro;
    this.refresh();
  }

  /** The acceleration last set, in g. */
  accelG(): readonly [number, number, number] {
    return this.accel;
  }

  /**
   * Etapa 18.9: asleep (PWR_MGMT_1 bit 6, as at power-up); awake, the gyroscope off when its three
   * axes are in standby (PWR_MGMT_2 bits 2:0), and the accelerometer alone cycling (bit 5).
   */
  powerSpans(): readonly PowerSpan[] {
    const pm1 = this.stored(Mpu6050.PWR_MGMT_1);
    const gyroOff = (this.stored(0x6c) & 0x07) === 0x07;
    let state = "acc-gyr";
    if (pm1 & 0x40) state = "sleep";
    else if (gyroOff) state = pm1 & 0x20 ? "acc-cycle" : "acc";
    return [{ state, until: Infinity }];
  }

  get asleep(): boolean {
    return (this.peek(Mpu6050.PWR_MGMT_1) & 0x40) !== 0;
  }

  protected override onWrite(reg: number): void {
    if (reg === Mpu6050.PWR_MGMT_1 || reg === Mpu6050.GYRO_CONFIG || reg === Mpu6050.ACCEL_CONFIG) this.refresh();
  }

  /** Each step of a range is half the counts per unit. */
  private counts(config: number, full: number): number {
    return this.asleep ? 0 : full / (1 << ((this.stored(config) >> 3) & 3));
  }

  private refresh(): void {
    const [g, dps] = [this.counts(Mpu6050.ACCEL_CONFIG, Mpu6050.LSB_PER_G), this.counts(Mpu6050.GYRO_CONFIG, Mpu6050.LSB_PER_DPS)];
    this.accel.forEach((v, axis) => this.poke16(Mpu6050.ACCEL_XOUT_H + axis * 2, v * g));
    this.gyro.forEach((v, axis) => this.poke16(Mpu6050.GYRO_XOUT_H + axis * 2, v * dps));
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

/**
 * The BMA530 accelerometer (Bosch BST-BMA530-DS000): CHIP_ID (0x00) reads 0xC2 and HEALTH_STATUS
 * (0x02) 0x0F once it is up (4.1); ACC_DATA_0…5 (0x18–0x1D) hold x, y and z, low byte first (4.2.2);
 * ACC_CONF_0 (0x30) turns it on (0x0F, as it wakes up) and ACC_CONF_2 (0x32) bits 1:0 choose the range,
 * ±2, 4, 8 (its reset value) or 16 g over 16 bits.
 */
export class Bma530 extends RegisterDevice {
  static readonly CHIP_ID = 0x00;
  static readonly HEALTH = 0x02;
  static readonly DATA = 0x18;
  static readonly CONF_0 = 0x30;
  static readonly CONF_2 = 0x32;
  private accel: readonly [number, number, number] = [0, 0, 1];
  constructor(address: 0x18 | 0x19 = 0x18) {
    super(address, { [Bma530.CHIP_ID]: 0xc2, [Bma530.HEALTH]: 0x0f, [Bma530.CONF_0]: 0x0f, [Bma530.CONF_2]: 0x0e });
    this.refresh();
  }
  get rangeG(): number {
    return 2 << (this.stored(Bma530.CONF_2) & 3);
  }
  /** The acceleration on each axis, in g. */
  setAccel(x: number, y: number, z: number): void {
    this.accel = [x, y, z];
    this.refresh();
  }
  protected override onWrite(reg: number): void {
    if (reg === Bma530.CONF_0 || reg === Bma530.CONF_2) this.refresh();
  }
  private refresh(): void {
    const on = (this.stored(Bma530.CONF_0) & 0x0f) !== 0;
    this.accel.forEach((g, axis) => {
      const raw = on ? Math.max(-32768, Math.min(32767, Math.round((g * 32768) / this.rangeG))) & 0xffff : 0;
      this.poke(Bma530.DATA + axis * 2, raw & 0xff);
      this.poke(Bma530.DATA + axis * 2 + 1, raw >> 8);
    });
  }
}

/**
 * The TMP102 temperature sensor (Texas Instruments SBOS397I, section 6.5.2 "Temperature
 * Register"): the pointer starts at 0x00, the temperature register, which reads as
 * two bytes, high first: a 12-bit two's-complement value in D15…D4, 0.0625 °C per LSB, in the
 * normal (not extended) mode the RPI-23 lab uses.
 */
export class Tmp102 extends RegisterDevice {
  static readonly TEMPERATURE = 0x00;
  static readonly LSB_C = 0.0625;
  constructor(address: 0x48 | 0x49 | 0x4a | 0x4b = 0x48) {
    super(address);
    this.setTemperature(25);
  }
  /** The temperature it measures, in °C (clamped to the 12-bit range). */
  setTemperature(celsius: number): void {
    const code = Math.max(-2048, Math.min(2047, Math.round(celsius / Tmp102.LSB_C)));
    const word = (code << 4) & 0xffff;
    this.poke(Tmp102.TEMPERATURE, word >> 8);
    this.poke(Tmp102.TEMPERATURE + 1, word & 0xff);
  }
}
