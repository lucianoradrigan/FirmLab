// Etapa 13.7: an I²C device as most sensors are: a bank of 8-bit registers behind a pointer.
// The controller writes the register address first, then data (written there, the pointer moving
// on) or, after a repeated start, reads (from the pointer, moving on). Pure: any engine that
// can call these five methods (avr8js's TWI, a test) drives it.

export interface I2cDevice {
  /** 7-bit address. */
  readonly address: number;
  /** A start or repeated start addressed to this device. */
  begin(write: boolean): void;
  write(byte: number): void;
  read(): number;
  end(): void;
}

export class RegisterDevice implements I2cDevice {
  readonly address: number;
  private readonly regs = new Uint8Array(256);
  private pointer = 0;
  private fresh = false;
  /** Called after a byte is written to a register (a model reacts: a reset, a wake-up). */
  protected onWrite(_reg: number, _value: number): void {}
  /**
   * Etapa 16.3: where the pointer goes after a byte. Most chips move on; a few keep a data port
   * in place (the BMI270's INIT_DATA takes its whole configuration file at one address).
   */
  protected nextPointer(reg: number): number {
    return (reg + 1) & 0xff;
  }

  constructor(address: number, initial: Readonly<Record<number, number>> = {}) {
    this.address = address;
    for (const [reg, value] of Object.entries(initial)) this.regs[Number(reg)] = value;
  }

  begin(write: boolean): void {
    this.fresh = write;
  }

  write(byte: number): void {
    if (this.fresh) {
      this.pointer = byte & 0xff;
      this.fresh = false;
      return;
    }
    const reg = this.pointer;
    this.regs[reg] = byte & 0xff;
    this.onWrite(reg, byte & 0xff);
    this.pointer = this.nextPointer(reg);
  }

  read(): number {
    const value = this.regs[this.pointer] ?? 0;
    this.pointer = this.nextPointer(this.pointer);
    return value;
  }

  end(): void {
    this.fresh = false;
  }

  /** What the firmware would read at a register (tests, and models setting their values). */
  peek(reg: number): number {
    return this.regs[reg & 0xff] ?? 0;
  }

  protected poke(reg: number, value: number): void {
    this.regs[reg & 0xff] = value & 0xff;
  }

  /** A signed 16-bit value, high byte first (the usual sensor layout). */
  protected poke16(reg: number, value: number): void {
    const v = Math.max(-32768, Math.min(32767, Math.round(value))) & 0xffff;
    this.poke(reg, v >> 8);
    this.poke(reg + 1, v & 0xff);
  }
}

/** The devices on one bus, by address: the engine asks it who answers. */
export class I2cBus {
  private readonly devices = new Map<number, I2cDevice>();
  private current: I2cDevice | null = null;

  attach(device: I2cDevice): void {
    this.devices.set(device.address, device);
  }

  /** Whether a device answers (ACK) the address. */
  connect(address: number, write: boolean): boolean {
    this.current = this.devices.get(address) ?? null;
    this.current?.begin(write);
    return this.current !== null;
  }

  write(byte: number): boolean {
    if (!this.current) return false;
    this.current.write(byte);
    return true;
  }

  read(): number {
    return this.current ? this.current.read() : 0xff;
  }

  stop(): void {
    this.current?.end();
    this.current = null;
  }
}
