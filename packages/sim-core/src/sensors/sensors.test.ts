import { describe, expect, it } from "vitest";
import { I2cBus } from "./i2c.ts";
import { applySensor, Bme280Id, Mpu6050 } from "./models.ts";

/** A controller's read of `n` registers from `reg`, the way Wire does it: write the pointer, repeated start, read. */
function readRegs(bus: I2cBus, address: number, reg: number, n: number): number[] | null {
  if (!bus.connect(address, true)) return null;
  bus.write(reg);
  bus.connect(address, false);
  const out = Array.from({ length: n }, () => bus.read());
  bus.stop();
  return out;
}

describe("the I²C sensor models", () => {
  it("answer only on their address and identify themselves", () => {
    const bus = new I2cBus();
    bus.attach(new Mpu6050());
    bus.attach(new Bme280Id(0x77));
    expect(readRegs(bus, 0x68, Mpu6050.WHO_AM_I, 1)).toEqual([0x68]);
    expect(readRegs(bus, 0x77, Bme280Id.ID, 1)).toEqual([0x60]);
    expect(readRegs(bus, 0x69, 0, 1)).toBeNull();
  });

  it("MPU-6050: asleep at reset, then the acceleration at 16384 LSB/g, high byte first", () => {
    const bus = new I2cBus();
    const mpu = new Mpu6050();
    bus.attach(mpu);
    mpu.setAccel(0.5, -1, 1);
    expect(readRegs(bus, 0x68, Mpu6050.ACCEL_XOUT_H, 6)).toEqual([0, 0, 0, 0, 0, 0]);
    // Wake it: PWR_MGMT_1 = 0.
    bus.connect(0x68, true);
    bus.write(Mpu6050.PWR_MGMT_1);
    bus.write(0);
    bus.stop();
    expect(readRegs(bus, 0x68, Mpu6050.ACCEL_XOUT_H, 6)).toEqual([0x20, 0x00, 0xc0, 0x00, 0x40, 0x00]);
  });

  it("go to an engine through one adapter, which says when it has no I²C bus", () => {
    const inputs: [string, number][] = [];
    const sink = { setInput: (pin: string, v: number) => inputs.push([pin, v]) };
    expect(applySensor(sink, { kind: "analog", pin: "PC0", volts: 2.5 })).toBe(true);
    expect(applySensor(sink, { kind: "digital-in", pin: "PD2", level: 0 })).toBe(true);
    expect(applySensor(sink, { kind: "i2c-registers", device: new Mpu6050() })).toBe(false);
    expect(inputs).toEqual([
      ["PC0", 2.5],
      ["PD2", 0],
    ]);
  });
});
