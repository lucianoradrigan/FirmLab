import { describe, expect, it } from "vitest";
import { Mpu6050 } from "../sensors/models.ts";
import { BALANCER, type BalancerInputs, FLOOR_DEG, imuOf, stepBalancer, UPRIGHT } from "./balancer.ts";
import { boot } from "./boot.ts";

// Línea T, T2d.9: the robot that stands up: its physics, its IMU, and the program of SYS-13.

const free = (more: Partial<BalancerInputs> = {}): BalancerInputs => ({ drive: 0, push: 0, held: false, ...more });
const deg = (rad: number) => (rad * 180) / Math.PI;
const after = (seconds: number, u: BalancerInputs, from = UPRIGHT) => {
  let s = from;
  for (let i = 0; i < seconds * 1000; i++) s = stepBalancer(s, u, 0.001);
  return s;
};

describe("the balancing robot's plant", () => {
  it("falls like an inverted pendulum: a small tilt grows as cosh(ωt)", () => {
    const tilt = 0.001;
    const w = Math.sqrt(9.81 / BALANCER.length);
    expect(after(0.3, free(), { ...UPRIGHT, tilt }).tilt / tilt).toBeCloseTo(Math.cosh(w * 0.3), 1);
  });
  it("does not depend on how the time was cut", () => {
    let fine = { ...UPRIGHT, tilt: 0.01 };
    for (let i = 0; i < 2000; i++) fine = stepBalancer(fine, free({ drive: 0.1 }), 100e-6);
    const whole = stepBalancer({ ...UPRIGHT, tilt: 0.01 }, free({ drive: 0.1 }), 0.2);
    expect(Math.abs(deg(fine.tilt - whole.tilt))).toBeLessThan(0.05);
  });
  it("leans back when the wheels go forward, ends on the floor, and a hand picks it up", () => {
    expect(after(0.1, free({ drive: 0.3 })).tilt).toBeLessThan(0);
    const down = after(2, free({ push: 0.2 }));
    expect(deg(down.tilt)).toBeCloseTo(FLOOR_DEG, 6);
    expect(deg(after(0.2, free({ held: true }), down).tilt)).toBeCloseTo(FLOOR_DEG - 24, 3); // a hand turns 120° a second
    expect(after(1, free({ held: true }), down)).toMatchObject({ tilt: 0, rate: 0 });
  });
  it("its IMU feels gravity when it is still, and the wheels' acceleration as if it were tilted", () => {
    const still = imuOf({ ...UPRIGHT, tilt: 0.1 }, free());
    expect(Math.atan2(-still.x, still.z)).toBeCloseTo(0.1, 9);
    const starting = imuOf(UPRIGHT, free({ drive: 0.5 }));
    expect(deg(Math.atan2(-starting.x, starting.z))).toBeLessThan(-45);
  });
});

describe("the MPU-6050's gyroscope", () => {
  it("reads 131 counts per °/s, and half at each wider range; asleep, nothing", () => {
    const chip = new Mpu6050();
    const y = () => ((chip.peek(0x45) << 8) | chip.peek(0x46)) & 0xffff;
    const write = (reg: number, v: number) => (chip.begin(true), chip.write(reg), chip.write(v), chip.end());
    chip.setMotion([0, 0, 1], [0, 100, 0]);
    expect(y()).toBe(0);
    write(Mpu6050.PWR_MGMT_1, 0);
    expect(y()).toBe(13100);
    write(Mpu6050.GYRO_CONFIG, 0x08);
    expect(y()).toBe(6550);
    chip.setMotion([0, 0, 1], [0, 2000, 0]);
    expect(y()).toBe(32767);
  });
});

describe("SYS-13 on the Uno", { timeout: 600_000 }, () => {
  const PINS = { A: "PD2", B: "PD3", STBY: "PD6", AIN1: "PD7", AIN2: "PB0", PWMA: "PB1" };
  const start = () => {
    const lab = boot("SYS-13", "balancer", PINS);
    lab.run(1500);
    expect(lab.text()).toContain("listo: suelta el robot");
    return lab;
  };
  const release = (lab: ReturnType<typeof start>) => {
    lab.dev.input({ hold: 0 });
    lab.run(1000);
    expect(lab.text()).toContain("suelto");
  };
  it("waits in the hand with its wheels still, then stands for 60 s near its mark, also against a push", () => {
    const lab = start();
    expect(lab.text()).toMatch(/giroscopo quieto: 1\.[12]\d/);
    lab.run(3000);
    expect(lab.state()).toMatchObject({ held: true, x: 0, stood: 0 });
    release(lab);
    let worst = 0;
    for (let i = 0; i < 620; i++) {
      if (i === 300) lab.dev.input({ shove: 0.4 });
      if (i === 450) lab.dev.input({ shove: 0 });
      lab.run(100);
      worst = Math.max(worst, Math.abs(lab.state()["tilt"] as number));
    }
    console.log(`SYS-13: 62 s, worst tilt ${worst}°, ${lab.state()["x"]} mm`);
    expect(lab.state()).toMatchObject({ falls: 0, fallen: false });
    expect(lab.state()["stood"]).toBeGreaterThanOrEqual(60);
    expect(lab.text()).toContain("de pie 60 s");
    expect(worst).toBeLessThan(15);
    expect(Math.abs(lab.state()["x"] as number)).toBeLessThan(500);
  });
  it("without control it falls at once; the motors are cut, and it stands again when it is picked up", () => {
    const lab = start();
    lab.say("control 0");
    release(lab);
    lab.run(2000);
    expect(lab.state()).toMatchObject({ falls: 1, fallen: true });
    expect(lab.text()).toMatch(/caido a los \d\.\d s: motores cortados/);
    lab.say("control 1");
    lab.dev.input({ hold: 1 });
    lab.run(3000);
    expect(lab.text()).toContain("derecho otra vez");
    lab.dev.input({ hold: 0 });
    lab.run(5000);
    expect(lab.state()).toMatchObject({ falls: 1, fallen: false });
  });
  it("taken in the hand while it balances, its wheels race and the program cuts them", () => {
    const lab = start();
    release(lab);
    lab.run(2000);
    lab.dev.input({ hold: 1 });
    let fastest = 0;
    for (let i = 0; i < 80; i++) {
      lab.run(100);
      fastest = Math.max(fastest, Math.abs(lab.state()["speed"] as number));
    }
    expect(fastest).toBeGreaterThan(1000);
    expect(lab.text()).toMatch(/a toda velocidad a los \d\.\d s: motores cortados/);
    expect(lab.state()["speed"]).toBe(0);
  });
  it.each(["ki 0", "kp 4", "vuelve 0"])("badly tuned (%s) it falls too", (order) => {
    const lab = start();
    lab.say(order);
    release(lab);
    for (let i = 0; i < 40 && !lab.state()["fallen"]; i++) lab.run(500);
    console.log(`SYS-13 ${order}: ${lab.text().match(/(caido|a toda).*/)?.[0]}`);
    expect(lab.state()["fallen"]).toBe(true);
    expect(lab.text()).toContain("motores cortados");
  });
});
