import { RegisterDevice } from "./i2c.ts";

// Etapa 16.3: the BMM350 magnetometer (Bosch BST-BMM350-DS001): CHIP_ID 0x00 reads 0x33; on
// I²C every read starts with two dummy bytes (the datasheet's "I²C read" timing: the driver
// skips them); the factory calibration is read word by word from OTP (OTP_CMD 0x50 = 0x20 |
// word, OTP_STATUS 0x55 bit 0 cmd_done, OTP_DATA 0x52/0x53); PMU_CMD 0x06 = 0x01 enters normal
// mode; INT_STATUS 0x30 (drdy bit 2) and X, Y, Z, T at 0x31–0x3C, 24 bits little-endian.
//
// This model's OTP is all zeros except what a zero OTP implies in Bosch's formulas: offsets
// 0, sensitivity 0 (+0.01 on Y), no temperature drift or cross-axis. The raw counts are the
// inverse of the nominal gains the driver applies (the API's update_default_coefiecents).

const SCALE = 1000000 / 1048576;
const COMMON = (1 / 1.5) * 0.714607238769531;
/** µT per count on X/Y and Z, and the temperature's counts per °C. */
const UT_PER_COUNT = [SCALE / (14.55 * 19.46 * COMMON), SCALE / (14.55 * 19.46 * COMMON), SCALE / (9.0 * 31.0 * COMMON)] as const;
const SENS = [0, 0.01, 0] as const;
const T_COUNTS = 0.00204 * COMMON * 1048576;

export class Bmm350 extends RegisterDevice {
  static readonly CHIP_ID = 0x00;
  static readonly PMU_CMD = 0x06;
  static readonly INT_STATUS = 0x30;
  static readonly OTP_CMD = 0x50;
  static readonly OTP_STATUS = 0x55;
  static readonly CMD = 0x7e;
  private dummies = 0;
  private field: [number, number, number] = [20, 0, -40];
  private celsius = 23;

  constructor(address: 0x14 | 0x15 = 0x14) {
    super(address);
    this.reset();
  }

  private reset(): void {
    for (let r = 0; r < 256; r++) this.poke(r, 0);
    this.poke(Bmm350.CHIP_ID, 0x33);
  }

  /** The magnetic field in µT on each axis (the Earth's: 25–65 µT) and the chip's temperature. */
  setField(values: Partial<Record<"mx" | "my" | "mz" | "celsius", number>>): void {
    this.field = [values.mx ?? this.field[0], values.my ?? this.field[1], values.mz ?? this.field[2]];
    this.celsius = values.celsius ?? this.celsius;
    this.refresh();
  }

  override begin(write: boolean): void {
    super.begin(write);
    this.dummies = write ? 0 : 2;
  }

  override read(): number {
    if (this.dummies > 0) {
      this.dummies--;
      return 0;
    }
    return super.read();
  }

  protected override onWrite(reg: number, value: number): void {
    if (reg === Bmm350.CMD && value === 0xb6) this.reset();
    if (reg === Bmm350.OTP_CMD && (value & 0xe0) === 0x20) {
      this.poke(0x52, 0); // OTP_DATA_MSB, LSB: the zero OTP
      this.poke(0x53, 0);
      this.poke(Bmm350.OTP_STATUS, 0x01);
    }
    if (reg === Bmm350.PMU_CMD) this.refresh();
  }

  private refresh(): void {
    const normal = this.peek(Bmm350.PMU_CMD) === 0x01;
    const le24 = (reg: number, v: number) => {
      const w = Math.max(-(1 << 23), Math.min((1 << 23) - 1, Math.round(v))) & 0xffffff;
      this.poke(reg, w & 0xff);
      this.poke(reg + 1, (w >> 8) & 0xff);
      this.poke(reg + 2, w >> 16);
    };
    this.field.forEach((ut, i) => le24(0x31 + 3 * i, normal ? ut / ((UT_PER_COUNT[i] ?? 1) * (1 + (SENS[i] ?? 0))) : 0));
    le24(0x3a, normal ? (this.celsius + 25.49) * T_COUNTS : 0);
    this.poke(Bmm350.INT_STATUS, normal ? 0x04 : 0);
  }
}
