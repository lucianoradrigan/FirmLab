import { describe, expect, it } from "vitest";
import { Apds9960, SWIPES } from "../sensors/apds9960.ts";
import { ledMa, Max30102 } from "../sensors/max30102.ts";
import { A3144, fsrOhms, mq2Ratio, reflected } from "./catalog-input.ts";
import { bootPart } from "./catalog-testkit.ts";

// Línea P, P3, batch 2: the figures of each data sheet, and each part's Uno program against its part.

const set = (c: Apds9960, reg: number, v: number) => {
  c.begin(true);
  c.write(reg);
  c.write(v);
  c.end();
};
const get = (c: Apds9960, reg: number, n = 1) => {
  c.begin(true);
  c.write(reg);
  c.begin(false);
  return Array.from({ length: n }, () => c.read());
};

const poke = (c: Max30102, reg: number, ...v: number[]) => {
  c.begin(true);
  c.write(reg);
  for (const x of v) c.write(x);
  c.end();
};
const peek = (c: Max30102, reg: number, n = 1) => {
  c.begin(true);
  c.write(reg);
  c.begin(false);
  return Array.from({ length: n }, () => c.read());
};

describe("the MAX30102, by its data sheet (19-7740, Rev 1)", () => {
  const boot = () => {
    const clock = { t: 0 };
    return { clock, c: new Max30102(() => clock.t) };
  };
  it("its part ID, 65,536 counts at 2.4 mA in the first range, and the current of each step (p. 3, 11 and 20)", () => {
    const { clock, c } = boot();
    expect(c.address).toBe(0xae >> 1);
    expect(peek(c, 0xff)).toEqual([0x15]);
    for (const [pa, ma] of [[0x0f, 3], [0x1f, 6.2], [0x3f, 12.6], [0x7f, 25.4], [0xff, 51]] as const) expect(ledMa(pa)).toBeCloseTo(ma, 6);
    poke(c, 0x0a, 0x07);
    poke(c, 0x0c, 0x0c, 0x0c);
    poke(c, 0x09, 0x03);
    clock.t = 0.0101;
    const [a, b, d] = peek(c, 0x07, 6);
    expect(Math.abs((((a! & 3) << 16) | (b! << 8) | d!) - 65_536) / 65_536).toBeLessThan(0.01);
  });
  it("keeps 32 samples; full, it stops or rolls over, and counts what was lost (p. 13 and 17)", () => {
    for (const roll of [0, 0x10]) {
      const { clock, c } = boot();
      poke(c, 0x08, roll);
      poke(c, 0x0a, 0x07);
      poke(c, 0x0c, 0x24, 0x24);
      poke(c, 0x09, 0x03);
      clock.t = 0.4001;
      const [write, over, read] = peek(c, 0x04, 3);
      expect(over).toBe(8);
      expect([write, read]).toEqual(roll ? [8, 8] : [0, 0]);
      peek(c, 0x07, 6);
      expect(peek(c, 0x05)).toEqual([0]);
    }
  });
  it("18 bits only up to 400 samples a second with both LEDs, and 1000 with one (tables 11 and 12, p. 23)", () => {
    const { c } = boot();
    poke(c, 0x0a, 0x1f);
    poke(c, 0x09, 0x03);
    expect(c.rate).toBe(400);
    poke(c, 0x09, 0x02);
    expect(c.rate).toBe(1000);
    poke(c, 0x09, 0x83);
    expect(c.measuring).toBe(false);
  });
});

describe("the input parts, by their data sheets", () => {
  it("FSR 402: the resistance axis of figures 3 and 4", () => {
    expect(fsrOhms(0)).toBeGreaterThan(1e6);
    expect(fsrOhms(1000)).toBe(1250);
    expect(fsrOhms(200) / 1000).toBeCloseTo(4, 0);
    expect(fsrOhms(10_000)).toBeLessThan(260);
  });
  it("TCRT5000: best at 2.5 mm, over 20 % from 0.2 to 15 mm", () => {
    expect(reflected(2.5)).toBe(1);
    for (const mm of [0.3, 1, 8, 14]) expect(reflected(mm)).toBeGreaterThan(0.2);
    expect(reflected(100)).toBeCloseTo(0.05);
  });
  it("MQ-2: the ends of the LPG line, and clean air flat", () => {
    expect(mq2Ratio(200)).toBeCloseTo(1.6, 1);
    expect(mq2Ratio(10_000)).toBeCloseTo(0.26, 2);
    expect(mq2Ratio(0)).toBe(9.7);
  });
  it("APDS-9960: its ID, 120 counts at 100 mm as page 5 sets it, and nothing while asleep", () => {
    let t = 0;
    const c = new Apds9960(() => t);
    expect(get(c, 0x92)).toEqual([0xab]);
    c.set(100, 500);
    expect(get(c, 0x9c)).toEqual([0]);
    set(c, 0x8e, 0x47); // 8 pulses of 8 µs
    set(c, 0x8f, 0x08); // gain 4, 100 mA
    set(c, 0x80, 0x05);
    t = 0.01;
    expect(get(c, 0x9c)).toEqual([120]);
    c.set(200, 500);
    expect(get(c, 0x9c)).toEqual([30]);
  });
  it("APDS-9960: a pass is read four eyes at a time, and only if it was looking", () => {
    const c = new Apds9960(() => 1);
    c.swipe("left");
    expect([c.missed, get(c, 0xae)[0]]).toEqual([1, 0]);
    set(c, 0x80, 0x45);
    for (const way of SWIPES) {
      c.swipe(way);
      const n = get(c, 0xae)[0]!;
      expect(n).toBe(24);
      const data = get(c, 0xfc, 4 * n);
      const peak = [0, 1, 2, 3].map((k) => Array.from({ length: n }, (_, i) => data[i * 4 + k]!).reduce((best, v, i, all) => (v > all[best]! ? i : best), 0));
      expect(peak.indexOf(Math.min(...peak))).toBe(SWIPES.indexOf(way));
      expect(get(c, 0xae)).toEqual([0]);
    }
  });
});

describe("the input parts' programs in the Uno", () => {
  it("encoder: counts every detent although each contact bounces, and its button", () => {
    const b = bootPart("rotary-encoder");
    b.run(50);
    b.dev.input({ detents: 7 });
    b.run(400);
    expect(b.last()).toBe("posicion: 7");
    b.dev.input({ detents: -3 });
    b.run(500);
    expect(b.last()).toBe("posicion: -3");
    expect(b.state()["edges"]).toBeGreaterThan(17 * 4);
    b.dev.input({ press: 1 });
    b.run(60);
    expect(b.last()).toBe("pulsador: apretado");
  });
  it("joystick: zero in the middle, a dead zone, and both ends", () => {
    const b = bootPart("joystick");
    b.run(300);
    expect(b.last()).toBe("x: 0 y: 0");
    b.dev.input({ x: 5, y: -100, press: 1 });
    b.run(450);
    expect(b.last()).toBe("x: 0 y: -100 apretado");
    b.dev.input({ x: 50, y: 0, press: 0 });
    b.run(450);
    expect(b.last()).toMatch(/^x: (49|50|51) y: 0$/);
  });
  it("PIR: one motion, and its delay after it stops", () => {
    const b = bootPart("pir-hc-sr501", { hold: 1 });
    b.run(100);
    b.dev.input({ moving: 1 });
    b.run(500);
    expect(b.last()).toBe("movimiento");
    b.dev.input({ moving: 0 });
    b.run(700);
    expect(b.last()).toBe("movimiento");
    b.run(500);
    expect(b.last()).toBe("quieto, tras 1.5 s");
  });
  it("FSR: nothing, and an estimate near the weight", () => {
    const b = bootPart("fsr-402");
    b.run(200);
    expect(b.last()).toBe("nadie aprieta");
    b.dev.input({ grams: 500 });
    b.run(700);
    const g = Number(/unos (\d+) g/.exec(b.last())?.[1]);
    expect(Math.abs(g - 500)).toBeLessThan(25);
  });
  it("limit switch: a cut wire stops it as the lever does", () => {
    const b = bootPart("limit-switch");
    b.run(100);
    expect(b.last()).toBe("final de carrera: listo");
    b.dev.input({ pressed: 1 });
    b.run(100);
    expect(b.last()).toBe("ALTO: tope o cable cortado");
    b.dev.input({ pressed: 0 });
    b.run(200);
    expect(b.last()).toBe("libre");
    b.dev.input({ cut: 1 });
    b.run(100);
    expect(b.last()).toBe("ALTO: tope o cable cortado");
    expect(b.lines().length).toBe(4);
  });
  it("Hall: closes over one field, opens under a lower one, and the north pole does nothing", () => {
    const b = bootPart("hall-a3144");
    b.run(50);
    for (const mt of [-40, 0, A3144.operate, A3144.release + 1, A3144.operate, 0, 40]) {
      b.dev.input({ mt });
      b.run(30);
    }
    expect(b.last()).toBe("pasadas del iman: 2");
  });
  it("TCRT5000: the black line, and its comparator", () => {
    const b = bootPart("tcrt5000");
    b.run(300);
    expect(b.last()).toBe("0.20 V: piso claro (DO en bajo)");
    b.dev.input({ floor: 2 });
    b.run(450);
    expect(b.last()).toMatch(/^4\.4\d V: linea negra \(DO en alto\)$/);
  });
  it("soil: from the air to the water", () => {
    const b = bootPart("soil-moisture", { wet: 0 });
    b.run(200);
    expect(b.last()).toMatch(/ [01] %: riega$/);
    b.dev.input({ wet: 100 });
    b.run(1100);
    expect(b.last()).toMatch(/ (99|100) %$/);
  });
  it("MQ-2: 1 in clean air, the alarm with gas, and a cold one that says nothing", () => {
    const b = bootPart("mq-2");
    b.run(3300);
    expect(b.last()).toMatch(/^Rs\/Raire: (0\.9\d|1\.0\d)$/);
    b.dev.input({ ppm: 2000 });
    b.run(1100);
    expect(b.last()).toMatch(/GAS O HUMO$/);
    b.dev.input({ heater: 0 });
    b.run(1100);
    expect(b.last()).not.toMatch(/GAS/);
  });
  it.each([48, 72, 150])("MAX30102: finds a pulse of %i, and says when there is no finger", (bpm) => {
    const b = bootPart("max30102", { finger: 0, bpm });
    b.run(1200);
    expect(b.text()).toContain("listo. No es un equipo medico");
    expect(b.last()).toBe("pon el dedo, quieto");
    b.dev.input({ finger: 1 });
    expect(b.run(10_000)["lost"]).toBe(0);
    expect(Math.abs(Number(/^pulso: (\d+) por minuto$/.exec(b.last())?.[1]) - bpm)).toBeLessThanOrEqual(4);
  });
  it("APDS-9960: the four gestures, how near and how much light", () => {
    const b = bootPart("apds-9960", { mm: 100, lux: 500 });
    b.run(1300);
    expect(b.text()).toContain("listo, chip 0xAB");
    expect(b.last()).toMatch(/^proximidad: 240 luz: 4\d\d$/);
    for (const [i, name] of ["arriba", "abajo", "izquierda", "derecha"].entries()) {
      b.dev.input({ swipe: i + 1 });
      b.run(300);
      expect(b.lines().filter((l) => l.startsWith("gesto")).at(-1)).toBe(`gesto: ${name}`);
      b.dev.input({ swipe: 0 });
    }
  });
});
