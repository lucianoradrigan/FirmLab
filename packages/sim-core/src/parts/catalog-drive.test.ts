import { describe, expect, it } from "vitest";
import { DROPS, FAN, fanRpm, SOLENOID } from "./catalog-drive.ts";
import { bootPart } from "./catalog-testkit.ts";

// Línea P, P3, batch 3: the figures of each data sheet, and each part's Uno program against its part.

describe("the drive parts, by their data sheets", () => {
  it("L298: its drop stays inside VCEsat of page 5, and the DRV8833's is 360 mΩ", () => {
    expect(DROPS[1](1)).toBeGreaterThanOrEqual(1.8);
    expect(DROPS[1](1)).toBeLessThanOrEqual(3.2);
    expect(DROPS[1](2)).toBeLessThanOrEqual(4.9);
    expect(DROPS[0](1)).toBeCloseTo(0.36);
  });
  it("fan: Noctua's three points, and stopped at 0 %", () => {
    expect(fanRpm(1)).toBe(2000);
    expect(fanRpm(0.2)).toBeCloseTo(450);
    expect(Math.abs(fanRpm(0.5) - 1100)).toBeLessThan(100); // "around 1100"
    expect(fanRpm(0)).toBe(0);
  });
  it("solenoid: at its duty cycle it settles at the sheet's 65 °C", () => {
    expect((SOLENOID.riseAlways * SOLENOID.onS) / (SOLENOID.onS + SOLENOID.offS)).toBe(SOLENOID.riseMax);
  });
});

describe("the drive parts' programs in the Uno", () => {
  it("DRV8833: ahead, on the spot, back and stopped", () => {
    const p = bootPart("drv8833");
    const s = p.run(1150);
    expect(p.last()).toBe("adelante");
    expect([Number(s["rpmA"]) > 120, Number(s["rpmB"]) > 120]).toEqual([true, true]);
    const spin = p.run(1200);
    expect(Number(spin["rpmA"])).toBeGreaterThan(90);
    expect(Number(spin["rpmB"])).toBeLessThan(-90);
    const back = p.run(1200);
    expect([Number(back["rpmA"]) < -120, Number(back["rpmB"]) < -120]).toEqual([true, true]);
    const still = p.run(1200);
    expect(Math.abs(Number(still["rpmA"]))).toBeLessThan(40);
  });
  it("L298N: with the same battery the motor turns slower, and the driver gets hotter", () => {
    const [a, b] = [bootPart("drv8833", { volts: 6 }), bootPart("l298n", { volts: 6 })];
    const [x, y] = [a.run(1150), b.run(1150)];
    expect(b.last()).toBe("adelante");
    expect(Number(y["rpmA"])).toBeLessThan(0.85 * Number(x["rpmA"]));
    expect(Number(y["rpmA"])).toBeGreaterThan(60);
    expect(Number(y["heat"])).toBeGreaterThan(10 * Number(x["heat"]));
  });
  it("stalled, neither turns", () => {
    for (const id of ["drv8833", "l298n"]) expect(bootPart(id, { load: 1 }).run(1000)["rpmA"], id).toBe(0);
  });
  it("DRV8825: 6400 pulses each way, none lost, none too short", () => {
    const p = bootPart("drv8825");
    let most = 0;
    for (let i = 0; i < 160 && !p.last().includes("derecha"); i++) most = Math.max(most, Math.abs(Number(p.run(10)["position"])));
    expect(p.last()).toBe("una vuelta a la derecha");
    p.run(100);
    expect(Math.abs(Number(p.state()["position"]))).toBe(6400);
    expect([p.state()["lost"], p.state()["short"]]).toEqual([0, 0]);
    p.run(2100);
    expect(p.last()).toBe("una vuelta a la izquierda");
    expect(p.state()["position"]).toBe(0);
  });
  it("TMC2209: 1600 pulses each way, none lost, and none too short for its 100 ns", () => {
    const p = bootPart("tmc2209");
    let s = p.run(1700);
    expect([s["position"], s["lost"], s["short"]]).toEqual([1600, 0, 0]);
    s = p.run(1900);
    expect([s["position"], s["asked"], s["lost"], s["enabled"]]).toEqual([0, 0, 0, false]);
    expect(p.lines()).toEqual(["tmc2209: una vuelta por lado", "una vuelta a la derecha", "una vuelta a la izquierda"]);
  });
  it("DRV8825: with the current too low it loses steps", () => {
    expect(Number(bootPart("drv8825", { current: 0.1 }).run(1500)["lost"])).toBeGreaterThan(0);
  });
  it("solenoid: the program keeps its rest and it hardly warms up; warm from before, it says so", () => {
    const p = bootPart("solenoid-5v");
    const s = p.run(5000);
    expect(p.text()).toContain("golpe\r\ndescansa");
    expect(Number(s["strokes"])).toBeGreaterThan(3);
    expect(s["longest"]).toBeCloseTo(0.2, 1);
    expect([Number(s["rise"]) < 10, s["hot"]]).toEqual([true, false]);
    expect(bootPart("solenoid-5v", { warm: 100 }).run(100)["hot"]).toBe(true);
  });
  it("pump: 50 ml each time", () => {
    const p = bootPart("water-pump-5v");
    expect(p.run(4000)["given"]).toBe(50);
    expect(p.text()).toContain("regado: 50 ml");
  });
  it("pump: without water it runs dry until it is damaged", () => {
    const dry = bootPart("water-pump-5v", { tank: 0 });
    expect(dry.run(1000)).toMatchObject({ dry: true, harm: false, given: 0 });
    expect(dry.run(13_500)["harm"]).toBe(true);
  });
  it("fan: 25 kHz, and what the program reads by its tachometer is its speed", () => {
    const p = bootPart("fan-4wire");
    p.run(3050);
    expect(p.state()["wrong"]).toBe(false);
    expect(p.state()["khz"]).toBeCloseTo(25, 0);
    expect(p.last()).toMatch(/^100 % -> \d+ rpm$/);
    expect(Math.abs(Number(/-> (\d+)/.exec(p.last())![1]) - FAN.max)).toBeLessThan(90);
    p.run(3000);
    expect(Math.abs(Number(/-> (\d+)/.exec(p.last())![1]) - fanRpm(0.5))).toBeLessThan(90);
  });
  it("fan: blocked, the program says so", () => {
    const stuck = bootPart("fan-4wire", { blocked: 1 });
    stuck.run(3100);
    expect(stuck.last()).toBe("100 % -> 0 rpm: TRABADO");
  });
});
