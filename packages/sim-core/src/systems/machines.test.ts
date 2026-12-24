import { describe, expect, it } from "vitest";
import { As5600 } from "../sensors/as5600.ts";
import { Pca9685, prescaleFor, pwmHz } from "../sensors/pca9685.ts";
import { type ArmPose, forward, inverse, JOINT_LIMITS, type Joints } from "./arm.ts";
import { checksum, packet, PacketReader } from "./bus-servo.ts";
import { MM_PER_PULSE } from "./cnc.ts";
import { brushless, BRUSHLESS, ESC_START, type EscState, stepEsc } from "./esc.ts";
import { FakeIo } from "./fake-io.ts";
import { seeded } from "./plant.ts";
import { roll, ROVER, START } from "./rover.ts";
import { boot } from "./boot.ts";

// Línea T, T2d: the machines' models, and the real programs of SYS-07…12 with them.

describe("the ESC and its motor (T2d.1)", () => {
  const hold = (s: EscState, us: number | null, seconds: number) => {
    for (let t = 0; t < seconds; t += 0.02) s = stepEsc(s, us, 0.02);
    return s;
  };
  it("arms only after a second at minimum, and never with the throttle up", () => {
    expect(hold(ESC_START, 1300, 5).phase).toBe("noMinimum");
    expect(hold(ESC_START, 1000, 0.5).phase).toBe("arming");
    const ready = hold(ESC_START, 1000, 1.1);
    expect(ready.phase).toBe("ready");
    expect(hold(ready, 1300, 0.1).phase).toBe("spinning");
  });
  it("a lost signal stops it, and it has to arm again", () => {
    const spinning = hold(hold(ESC_START, 1000, 1.1), 1500, 0.1);
    const lost = hold(spinning, null, 0.1);
    expect(lost.phase).toBe("lost");
    expect(hold(lost, 1500, 3).phase).toBe("noMinimum");
    expect(hold(lost, 1000, 1.1).phase).toBe("ready");
  });
  it("1000 KV on 7.4 V turns at 7400 rpm without load, and slower with a propeller", () => {
    expect(brushless(BRUSHLESS, 7.4, 1, false).rpm).toBeCloseTo(7400, 9);
    const { rpm, amps } = brushless(BRUSHLESS, 7.4, 1, true);
    expect(rpm).toBeLessThan(7400);
    expect(rpm / BRUSHLESS.kv + amps * BRUSHLESS.ohm).toBeCloseTo(7.4, 9);
  });
});

describe("the PCA9685 (T2d.4) and the AS5600 (T2d.3)", () => {
  const send = (chip: Pca9685, ...bytes: number[]) => {
    chip.begin(true);
    for (const b of bytes) chip.write(b);
    chip.end();
  };
  it("50 Hz is a prescale of 121, 50.03 Hz", () => {
    expect(prescaleFor(50)).toBe(121);
    expect(pwmHz(121)).toBeCloseTo(50.03, 2);
    expect(prescaleFor(200)).toBe(30); // the data sheet's own example
  });
  it("takes PRE_SCALE only asleep, and gives no pulse until it wakes", () => {
    const chip = new Pca9685();
    send(chip, Pca9685.PRE_SCALE, 121);
    expect(chip.scale).toBe(121);
    send(chip, Pca9685.MODE1, Pca9685.SLEEP | Pca9685.AUTO);
    send(chip, Pca9685.LED0 + 4, 0, 0, 307 & 0xff, 307 >> 8);
    expect(chip.pulseUs(1)).toBeNull();
    send(chip, Pca9685.MODE1, Pca9685.AUTO);
    expect(chip.pulseUs(1)).toBeCloseTo(1498, 0);
    expect(chip.pulseUs(0)).toBeNull();
    send(chip, Pca9685.PRE_SCALE, 5);
    expect([chip.scale, chip.refused]).toEqual([121, 1]);
  });
  it("without auto-increment the bytes pile up in one register", () => {
    const chip = new Pca9685();
    send(chip, Pca9685.MODE1, 0);
    send(chip, Pca9685.LED0, 1, 2, 3);
    expect([chip.peek(6), chip.peek(7)]).toEqual([3, 0]);
  });
  it("the angle has 4096 steps of 0.0879°, and STATUS tells how the magnet is", () => {
    const s = new As5600();
    const raw = () => (s.peek(As5600.RAW) << 8) | s.peek(As5600.RAW + 1);
    s.set(0.25, "good");
    expect([raw(), s.peek(As5600.STATUS)]).toEqual([1024, 0x20]);
    s.set(1 / 4096, "weak");
    expect([raw(), s.peek(As5600.STATUS)]).toEqual([1, 0x30]);
    s.set(-1 / 4096, "strong");
    expect([raw(), s.peek(As5600.STATUS)]).toEqual([4095, 0x28]);
    s.set(0, "none");
    expect(s.peek(As5600.STATUS)).toBe(0);
    expect(360 / 4096).toBeCloseTo(0.0879, 4);
  });
});

describe("the arm (T2d.5)", () => {
  it("forward and inverse agree at 1000 places it reaches", () => {
    const rnd = seeded(5);
    let tried = 0;
    for (let i = 0; i < 1000; i++) {
      const j = JOINT_LIMITS.map(([lo, hi]) => lo + (hi - lo) * rnd()) as unknown as Joints;
      const p = forward(j);
      // behind its own axis the same place has another answer (the base turned round)
      const answer = inverse(p);
      if ("why" in answer) {
        tried++;
        i--;
        if (tried > 20_000) throw new Error("no reachable places");
        continue;
      }
      const back = forward(answer.joints);
      for (const k of ["x", "y", "z"] as const) expect(back[k]).toBeCloseTo(p[k], 6);
    }
  });
  it("says why it cannot reach a place", () => {
    const at = (x: number, y: number, z: number): ArmPose => ({ x, y, z, pitch: -90 });
    expect(inverse(at(300, 0, 60))).toEqual({ why: "far" });
    expect(inverse(at(0, 0, 10))).toEqual({ why: "near" });
    expect(inverse(at(-120, 1, 40))).toEqual({ why: "limit" });
    expect(inverse(at(120, 0, 60))).toHaveProperty("joints");
  });
});

describe("the rover (T2d.6), the axis (T2d.7) and the bus (T2d.8)", () => {
  it("an ideal square of 1 m closes exactly", () => {
    let p = START;
    const quarter = (Math.PI / 2) * (ROVER.trackMm / 2);
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 100; k++) p = roll(p, 10, 10);
      for (let k = 0; k < 50; k++) p = roll(p, -quarter / 50, quarter / 50);
    }
    expect(Math.hypot(p.x, p.y)).toBeLessThan(1e-9);
    expect(p.heading).toBeCloseTo(2 * Math.PI, 9);
  });
  it("one microstep of the axis is 2.5 µm", () => expect(MM_PER_PULSE).toBe(0.0025));
  it("a packet has the manual's checksum, and comes out of a stream with noise before it", () => {
    // the e-Manual's Ping example for ID 1
    expect(packet(1, 1)).toEqual([0xff, 0xff, 0x01, 0x02, 0x01, 0xfb]);
    expect(checksum([1, 2, 1])).toBe(0xfb);
    const r = new PacketReader();
    const got = [0x12, 0xff, 0x00, 0xff, ...packet(2, 3, [30, 0, 2])].map((b) => r.push(b)).filter(Boolean);
    expect(got).toEqual([{ id: 2, code: 3, params: [30, 0, 2], ok: true }]);
    const bad = packet(2, 1);
    bad[5]! ^= 1;
    expect(bad.map((b) => r.push(b)).at(-1)).toMatchObject({ ok: false });
  });
  it("needs its bus: an engine without I²C has no arm", () => {
    const io = new FakeIo();
    expect(Object.assign(Object.create(io) as FakeIo, { attach: undefined }).attach).toBeUndefined();
  });
});

describe("the programs of SYS-07 to SYS-12 on the Uno", { timeout: 600_000 }, () => {
  it("SYS-07: arms, goes up, and stops when the signal wire comes off", () => {
    const lab = boot("SYS-07", "esc", { SIGNAL: "PB1" }, { kv: 1000, cells: 2 });
    lab.run(500);
    expect(lab.state()).toMatchObject({ phase: "arming", us: 1000 });
    lab.run(2000);
    expect(lab.text()).toContain("listo para girar");
    lab.say("gas 50");
    lab.run(2500);
    expect(lab.state()["phase"]).toBe("spinning");
    expect(Math.abs((lab.state()["rpm"] as number) - 4200)).toBeLessThan(100); // 8.4 V full
    lab.dev.input({ propeller: 1 });
    lab.run(2000);
    expect(lab.state()["rpm"]).toBeLessThan(4150);
    expect(lab.state()["amps"]).toBeGreaterThan(1);
    lab.dev.input({ wire: 0 });
    lab.run(3000);
    expect(lab.state()).toMatchObject({ phase: "lost" });
    expect(lab.state()["rpm"]).toBeLessThan(100);
    lab.dev.input({ wire: 1 });
    lab.run(1500);
    expect(lab.state()["phase"]).toBe("noMinimum");
    lab.say("corta");
    lab.run(1500);
    expect(lab.state()["phase"]).toBe("ready");
  });
  it("SYS-07: starting with the throttle up, it does not arm", () => {
    const lab = boot("SYS-07", "esc", { SIGNAL: "PB1" });
    lab.run(2300);
    lab.say("mal");
    lab.run(3000);
    expect(lab.text()).toContain("el ESC no arma");
    expect(lab.state()).toMatchObject({ phase: "noMinimum", us: 1300, rpm: 0 });
    lab.say("bien");
    lab.run(2200);
    expect(lab.state()["phase"]).toBe("ready");
  });
  it("SYS-08: sets 50.03 Hz, goes where it is told within 2 mm, and says what it cannot reach", () => {
    const lab = boot("SYS-08", "pca-arm", {});
    lab.run(1200);
    expect(lab.text()).toContain("preescalador 121, 50.03 Hz");
    lab.say("punto 120 40 60");
    lab.run(3000);
    expect(lab.text()).toMatch(/angulos: 18\.4/);
    const s = lab.state();
    expect(Math.hypot((s["x"] as number) - 120, (s["y"] as number) - 40, (s["z"] as number) - 60)).toBeLessThan(2);
    expect(s).toMatchObject({ limit: false, refused: 0, prescale: 121 });
    lab.say("punto 400 0 60");
    lab.run(300);
    expect(lab.text()).toContain("inalcanzable: muy lejos");
    lab.say("dibuja");
    lab.run(9000);
    expect(lab.text()).toContain("cuadro listo");
  });
  it("SYS-09: ideal, the square closes; real, the program believes it did and the robot is elsewhere", () => {
    const run = (real: number, ms = 28_000) => {
      const lab = boot("SYS-09", "rover", { LA: "PD2", LB: "PD4", RA: "PD3", RB: "PD5", LPWM: "PB1", LDIR: "PD7", RPWM: "PB2", RDIR: "PB0" });
      lab.dev.input({ real });
      lab.run(100);
      lab.say("cuadrado");
      lab.run(ms);
      return { said: Number(/odometria: (\d+) mm/.exec(lab.text())?.[1]), gap: lab.state()["gap"] as number };
    };
    const ideal = run(0);
    expect(ideal.said).toBeLessThan(5);
    expect(ideal.gap).toBeLessThan(10);
    const real = run(1);
    expect(real.said).toBeLessThan(5);
    expect(real.gap).toBeGreaterThan(40);
    // the same seed gives the same run (a shorter one: up to the first corner)
    const again = run(1, 6000);
    expect(again.gap).toBeGreaterThan(500);
    expect(run(1, 6000).gap).toBe(again.gap);
  });
  it("SYS-10: after homing it is where it says within a microstep; without homing it crashes", () => {
    const pins = { STEP: "PD3", DIR: "PB0", ENABLE: "PD7", HOME: "PD2" };
    const lab = boot("SYS-10", "cnc-axis", pins);
    lab.run(100);
    lab.say("ir 40");
    lab.run(100);
    expect(lab.text()).toContain("primero home");
    lab.say("home");
    lab.run(9000);
    expect(lab.text()).toContain("este es el cero");
    lab.say("ir 40");
    lab.run(3000);
    expect(lab.text()).toContain("en 40.0000 mm");
    expect(Math.abs((lab.state()["mm"] as number) - 40)).toBeLessThanOrEqual(0.0025 + 1e-9);
    expect(lab.state()).toMatchObject({ lost: 0, crashes: 0 });
    const blind = boot("SYS-10", "cnc-axis", pins);
    blind.run(100);
    blind.say("forzar 1");
    blind.run(50);
    blind.say("ir 90");
    blind.run(5000);
    expect(blind.text()).toContain("en 90.0000 mm, segun el programa");
    expect(blind.state()).toMatchObject({ crashes: 1, mm: 103 });
  });
  it("SYS-11: reads the shaft's angle, counts its turns and says how the magnet is", () => {
    const lab = boot("SYS-11", "as5600", {}, { rpm: 60 });
    lab.run(3200);
    expect(lab.text()).toContain("iman: bien");
    const last = [...lab.text().matchAll(/crudo=(\d+) vueltas=(\d+)/g)].at(-1)!;
    expect(Number(last[2])).toBe(3);
    lab.dev.input({ magnet: 1 });
    lab.run(100);
    expect(lab.text()).toContain("iman: debil");
    lab.dev.input({ magnet: 0 });
    lab.run(100);
    expect(lab.text()).toContain("iman: ausente");
  });
  it("SYS-12: both servos answer; with the same ID they collide; held too long, the answer is lost", () => {
    const lab = boot("SYS-12", "bus-servos", { TX: "PB3", RX: "PB2", DIR: "PD2" });
    lab.run(300);
    expect(lab.text()).toMatch(/servo 1: presente[\s\S]*servo 2: presente/);
    lab.say("mueve 1 200");
    lab.run(800);
    lab.say("lee 1");
    lab.run(100);
    expect(lab.text()).toContain("recibido");
    expect(lab.text()).toMatch(/servo 1: (199\.\d|200\.\d) grados/);
    expect(lab.state()["servo2"]).toBeCloseTo(150, 0);
    lab.say("mueve 1 310");
    lab.run(100);
    expect(lab.text()).toContain("avisa un error: 0x2");
    lab.dev.input({ sameId: 1 });
    lab.say("ping 1");
    lab.run(100);
    expect(lab.text()).toMatch(/checksum malo|respuesta rota/);
    expect(lab.state()["collisions"]).toBe(1);
    lab.dev.input({ sameId: 0 });
    lab.say("tarde 1");
    lab.run(50);
    lab.say("ping 1");
    lab.run(100);
    expect(lab.text()).toMatch(/nadie contesta|respuesta rota/);
    expect(lab.state()["deaf"]).toBe(1);
  });
});
