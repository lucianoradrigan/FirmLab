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

describe("Etapa 14.3: TMP102 and MCP3008", () => {
  it("TMP102: reads 12 bits in D15…D4 at 0.0625 °C, signed", async () => {
    const { I2cBus, Tmp102 } = await import("./index.ts");
    const bus = new I2cBus();
    const tmp = new Tmp102(0x48);
    bus.attach(tmp);
    const read = () => {
      bus.connect(0x48, true);
      bus.write(0x00);
      bus.connect(0x48, false);
      const hi = bus.read();
      const lo = bus.read();
      bus.stop();
      let code = ((hi << 8) | lo) >> 4;
      if (code & 0x800) code -= 0x1000;
      return code * 0.0625;
    };
    tmp.setTemperature(23.5);
    expect(read()).toBe(23.5);
    tmp.setTemperature(-10.25);
    expect(read()).toBe(-10.25);
  });

  it("MCP3008: answers the lab's three-byte frame with the 10-bit code", async () => {
    const { Mcp3008 } = await import("./index.ts");
    const adc = new Mcp3008(3.3);
    adc.setVolts(0, 1.65);
    const rx = adc.transfer([1, (8 | 0) << 4, 0]);
    expect(((rx[1] ?? 0) & 3) * 256 + (rx[2] ?? 0)).toBe(512);
    adc.setVolts(3, 3.3);
    expect(adc.transfer([1, (8 | 3) << 4, 0])[2]).toBe(0xff);
    expect(adc.code(3)).toBe(1023);
    // No start bit: nothing comes back.
    expect(adc.transfer([0, 0x80, 0])).toEqual([0, 0, 0]);
  });

  it("builds models by name and sets their values", async () => {
    const { i2cModel, setI2cValues, Mpu6050 } = await import("./index.ts");
    expect(i2cModel("tmp102", 0x10)).toBeNull();
    const mpu = i2cModel("mpu6050", 0x68);
    expect(mpu).toBeInstanceOf(Mpu6050);
    if (!(mpu instanceof Mpu6050)) return;
    setI2cValues(mpu, { ax: 0.5 });
    expect(mpu.accelG()).toEqual([0.5, 0, 1]);
  });
});
