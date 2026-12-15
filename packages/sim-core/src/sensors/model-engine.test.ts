import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Bme688, bme688CalibrationFromRegisters, bme688Humidity, bme688Pressure, bme688Temperature } from "./bme688.ts";
import { Bmm350, bmm350CoefficientRecord, bmm350Coefficients, bmm350Compensate, bmm350Raw } from "./bmm350.ts";
import { I2cBus } from "./i2c.ts";
import { applyCalibration, applyReading, type CalibrationLike, decodeCrudo } from "./model-binding.ts";
import { interpolate, type ModelSpec, readCsvColumns, responseAt, SensorModelEngine } from "./model-engine.ts";
import { allanDeviation, lag1, standardDeviation } from "./stats.ts";

// Etapa 17.3: the sensor model engine (contract §5.4) and its link to the register models.

const packs = new URL("../../../../packs/components/", import.meta.url);
const text = (rel: string) => readFileSync(new URL(rel, packs), "utf8");
const pack = <T = ModelSpec>(rel: string): T => JSON.parse(text(rel)) as T;

const noiseModel = (params: object, rate = 100): ModelSpec => ({
  id: "t",
  sensor: "bmi270",
  tipo: "ruido-deriva",
  origen: { escenario: "quieto", capturas: [] },
  magnitudes: [{ nombre: "acc_x", unidad: "g" }],
  calibracion: null,
  parametros: { frecuencia_hz: rate, magnitudes: { acc_x: params } },
});

function series(engine: SensorModelEngine, seconds: number, rate: number, name = "acc_x"): number[] {
  const out: number[] = [];
  for (let i = 1; i <= seconds * rate; i++) out.push(engine.sample(i / rate).values[name] ?? Number.NaN);
  return out;
}

describe("the sensor model engine (Etapa 17.3)", () => {
  it("repeats the same sequence with the same seed, and another with another seed", () => {
    const m = pack("bmi270/models/bmi270-ruido-deriva-sintetico/model.json");
    const a = series(new SensorModelEngine(m, { seed: 42 }), 2, 100);
    const b = series(new SensorModelEngine(m, { seed: 42 }), 2, 100);
    const c = series(new SensorModelEngine(m, { seed: 43 }), 2, 100);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    // Seeking back starts again: the same run.
    const e = new SensorModelEngine(m, { seed: 42 });
    series(e, 2, 100);
    expect(series(e, 2, 100)).toEqual(a);
  });

  describe("ruido-deriva", () => {
    it("reproduces its standard deviation and its AR(1) correlation", () => {
      const e = new SensorModelEngine(noiseModel({ sesgo: 0.02, ruido_blanco_sd: 0.01, ar1_phi: 0.5, paseo_aleatorio_sd: 0 }), { seed: 7 });
      e.setBase({ acc_x: 1 });
      const xs = series(e, 600, 100);
      expect(standardDeviation(xs)).toBeGreaterThan(0.01 * 0.97);
      expect(standardDeviation(xs)).toBeLessThan(0.01 * 1.03);
      expect(lag1(xs)).toBeCloseTo(0.5, 1);
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      expect(mean).toBeCloseTo(1.02, 3);
    });

    it("reproduces its Allan deviation: white noise averaged down, plus the random walk", () => {
      const sd = 0.01;
      const q = 0.001;
      const rate = 100;
      const e = new SensorModelEngine(noiseModel({ sesgo: 0, ruido_blanco_sd: sd, ar1_phi: 0, paseo_aleatorio_sd: q }, rate), { seed: 3 });
      const xs = series(e, 2000, rate);
      // σ_A(τ)² = σ²/(τ·rate) for white noise + q²·τ/3 for a random walk (IEEE Std 952, annex C).
      for (const tau of [0.1, 1, 10]) {
        const expected = Math.sqrt((sd * sd) / (tau * rate) + (q * q * tau) / 3);
        const got = allanDeviation(xs, rate, tau);
        expect(got / expected, `τ = ${tau} s`).toBeGreaterThan(0.9);
        expect(got / expected, `τ = ${tau} s`).toBeLessThan(1.1);
      }
    });

    it("moves with the ambient temperature by its coefficient", () => {
      const e = new SensorModelEngine(noiseModel({ sesgo: 0, ruido_blanco_sd: 0, ar1_phi: 0, paseo_aleatorio_sd: 0, coef_temperatura: 0.002, temp_ref_c: 25 }));
      e.setAmbient(35);
      expect(e.sample(0.5).values["acc_x"]).toBeCloseTo(0.02, 9);
    });
  });

  describe("respuesta", () => {
    it("a first-order pulse rises with τ while it lasts and falls with τ after", () => {
      const shape = { forma: "primer-orden", ganancia: 10, tau_s: 2, duracion_s: 4 } as const;
      expect(responseAt(shape, 2)).toBeCloseTo(10 * (1 - Math.exp(-1)), 9);
      expect(responseAt(shape, 6)).toBeCloseTo(10 * ((1 - Math.exp(-3)) - (1 - Math.exp(-1))), 9);
      expect(responseAt({ ...shape, retardo_s: 1 }, 0.5)).toBe(0);
    });

    it("a second-order step overshoots when underdamped and settles at its gain", () => {
      const shape = { forma: "segundo-orden", ganancia: 1, tau_s: 0.1, zeta: 0.3 } as const;
      const peak = Math.max(...Array.from({ length: 200 }, (_, i) => responseAt(shape, i * 0.005)));
      expect(peak).toBeCloseTo(1 + Math.exp((-0.3 * Math.PI) / Math.sqrt(1 - 0.09)), 2);
      expect(responseAt(shape, 5)).toBeCloseTo(1, 6);
      expect(responseAt({ ...shape, zeta: 1 }, 5)).toBeCloseTo(1, 6);
      expect(responseAt({ ...shape, zeta: 2 }, 50)).toBeCloseTo(1, 6);
    });

    it("answers its event, on top of the value the student set", () => {
      const m = pack("bme688/models/bme688-respuesta-sintetico/model.json");
      const e = new SensorModelEngine(m);
      expect(e.event).toBe("soplar");
      e.setBase({ hum: 40 });
      expect(e.sample(1).values["hum"]).toBe(40);
      e.trigger();
      expect(e.sample(1.3).values["hum"]).toBe(40);
      expect(e.sample(3.3).values["hum"]).toBeGreaterThan(48);
      expect(e.sample(60).values["hum"]).toBeCloseTo(40, 3);
    });

    it("a tap is a damped oscillation that dies out", () => {
      const e = new SensorModelEngine(pack("bmi270/models/bmi270-respuesta-sintetico/model.json"));
      e.setBase({ acc_z: 1 });
      e.trigger();
      const zs = Array.from({ length: 100 }, (_, i) => e.sample(i * 0.001).values["acc_z"] ?? 0);
      expect(Math.max(...zs)).toBeGreaterThan(1.5);
      expect(Math.min(...zs)).toBeLessThan(0.7);
      expect(e.sample(1).values["acc_z"]).toBeCloseTo(1, 3);
    });
  });

  describe("tabla", () => {
    it("interpolates linearly, clamped or wrapped", () => {
      const pts = [[0, 0, 10], [10, 1, 20], [20, 3, 30]];
      expect(interpolate(pts, 5, 1, null)).toBe(0.5);
      expect(interpolate(pts, 15, 2, null)).toBe(25);
      expect(interpolate(pts, 99, 1, null)).toBe(3);
      expect(interpolate(pts, -3, 1, null)).toBe(0);
      expect(interpolate(pts, 25, 1, 20)).toBe(0.5);
    });

    it("gives the compass's field by heading, around the circle", () => {
      const e = new SensorModelEngine(pack("bmm350/models/bmm350-tabla-sintetico/model.json"));
      expect(e.tableRange()).toEqual({ name: "rumbo", unit: "deg", min: 0, max: 360 });
      e.setInput(90);
      expect(e.sample(0).values).toEqual({ mag_x: 0, mag_y: -25 });
      e.setInput(450);
      expect(e.sample(0).values["mag_y"]).toBe(-25);
      e.setInput(45);
      // Halfway between 30° (21.65 µT) and 60° (12.5 µT).
      expect(e.sample(0).values["mag_x"]).toBeCloseTo((21.65 + 12.5) / 2, 6);
    });
  });

  describe("reproduccion", () => {
    it("replays the capture, each row held until the next, in a loop", () => {
      const m = pack("bmi270/models/bmi270-reproduccion-sintetico/model.json");
      const csv = text("bmi270/models/bmi270-reproduccion-sintetico/data.csv");
      const { columns, data } = readCsvColumns(csv);
      const accX = data[columns.indexOf("acc_x_g")] ?? [];
      const e = new SensorModelEngine(m, { csv });
      expect(e.duration()).toBeCloseTo(19.98, 6);
      expect(e.sample(0).values["acc_x"]).toBe(accX[0]);
      expect(e.sample(0.031).values["acc_x"]).toBe(accX[1]);
      expect(e.sample(20.031).values["acc_x"]).toBe(accX[1]);
      expect(e.sample(20.031).raw?.["acc_x_raw"]).toBe(data[columns.indexOf("acc_x_raw")]?.[1]);
    });
  });
});

describe("a model into the register models (Etapa 17.3)", () => {
  function readBme688(chip: Bme688): { celsius: number; pa: number; rh: number } {
    const bus = new I2cBus();
    bus.attach(chip);
    const regs = (start: number, n: number) => {
      bus.connect(0x77, true);
      bus.write(start);
      bus.connect(0x77, false);
      const out = Array.from({ length: n }, () => bus.read());
      bus.stop();
      return out;
    };
    // The driver reads the calibration from the chip, as bme688.c does.
    const nvm: Record<number, number> = {};
    regs(0x8a, 23).forEach((b, i) => (nvm[0x8a + i] = b));
    regs(0xe1, 14).forEach((b, i) => (nvm[0xe1 + i] = b));
    regs(0x00, 3).forEach((b, i) => (nvm[i] = b));
    const k = bme688CalibrationFromRegisters(nvm);
    bus.connect(0x77, true);
    bus.write(0x74);
    bus.write(0x01);
    bus.stop();
    const [p0 = 0, p1 = 0, p2 = 0, t0 = 0, t1 = 0, t2 = 0, h0 = 0, h1 = 0] = regs(0x1f, 8);
    const { centi, tFine } = bme688Temperature(k, (t0 << 12) | (t1 << 4) | (t2 >> 4));
    return { celsius: centi / 100, pa: bme688Pressure(k, tFine, (p0 << 12) | (p1 << 4) | (p2 >> 4)), rh: bme688Humidity(k, tFine, (h0 << 8) | h1) / 1000 };
  }

  it("the BME688 takes the chip's calibration, and its raw codes then read back the capture", () => {
    const m = pack("bme688/models/bme688-reproduccion-sintetico/model.json");
    const cal = pack<CalibrationLike>("bme688/calibracion/chip-sintetico.json");
    const csv = text("bme688/models/bme688-reproduccion-sintetico/data.csv");
    const chip = new Bme688(0x77);
    expect(applyCalibration(chip, cal)).toBe(true);
    expect(chip.calibration().t1).toBe(25700);
    const e = new SensorModelEngine(m, { csv });
    const reading = e.sample(300);
    applyReading(chip, "bme688", reading, { raw: true });
    const got = readBme688(chip);
    // The raw codes give, with this chip's calibration, the value the capture wrote next to them.
    expect(got.celsius).toBeCloseTo(reading.values["temp"] ?? 0, 1);
    expect(got.pa / 100).toBeCloseTo(reading.values["press"] ?? 0, 0);
    expect(got.rh).toBeCloseTo(reading.values["hum"] ?? 0, 0);
    // With the default calibration, the same raw codes read something else.
    const other = new Bme688(0x77);
    applyReading(other, "bme688", reading, { raw: true });
    expect(Math.abs(readBme688(other).celsius - got.celsius)).toBeGreaterThan(0.5);
  });

  it("the BMM350's compensation, inverted exactly for any OTP", () => {
    const otp = decodeCrudo(pack<CalibrationLike>("bmm350/calibracion/chip-sintetico.json")).otp ?? [];
    const k = bmm350Coefficients(otp);
    expect(k.offset.slice(0, 3)).toEqual([3, -2, 5]);
    for (const [field, celsius] of [[[25, -10, -40], 23], [[-60, 33, 12], 41]] as const) {
      const back = bmm350Compensate(k, bmm350Raw(k, field, celsius));
      back.field.forEach((v, i) => expect(v).toBeCloseTo(field[i] ?? 0, 6));
      expect(back.celsius).toBeCloseTo(celsius, 6);
    }
  });

  it("the BMM350 serves its OTP to the driver, and the field set reads back through it", () => {
    const otp = decodeCrudo(pack<CalibrationLike>("bmm350/calibracion/chip-sintetico.json")).otp ?? [];
    const chip = new Bmm350(0x14);
    applyCalibration(chip, { otp });
    const bus = new I2cBus();
    bus.attach(chip);
    const write = (reg: number, v: number) => {
      bus.connect(0x14, true);
      bus.write(reg);
      bus.write(v);
      bus.stop();
    };
    const read = (reg: number, n: number) => {
      bus.connect(0x14, true);
      bus.write(reg);
      bus.connect(0x14, false);
      const out = Array.from({ length: n + 2 }, () => bus.read()).slice(2);
      bus.stop();
      return out;
    };
    const words = Array.from({ length: 32 }, (_, w) => {
      write(0x50, 0x20 | w);
      const [msb = 0, lsb = 0] = read(0x52, 2);
      return (msb << 8) | lsb;
    });
    expect(words).toEqual(otp);
    write(0x06, 0x01);
    chip.setField({ mx: 18, my: -7, mz: -35, celsius: 30 });
    const d = read(0x31, 12);
    const raw = [0, 1, 2, 3].map((i) => {
      const v = (d[3 * i] ?? 0) | ((d[3 * i + 1] ?? 0) << 8) | ((d[3 * i + 2] ?? 0) << 16);
      return v >= 1 << 23 ? v - (1 << 24) : v;
    });
    const back = bmm350Compensate(bmm350Coefficients(words), raw);
    expect(back.field[0]).toBeCloseTo(18, 1);
    expect(back.field[1]).toBeCloseTo(-7, 1);
    expect(back.field[2]).toBeCloseTo(-35, 1);
    expect(back.celsius).toBeCloseTo(30, 1);
  });
});

// Etapa 18.2 (D1): a calibration file keeps what was read (`crudo`) and the coefficients decoded
// from it, under sim-core's names. Both must agree, decoded as the driver and sim-core do.
describe("calibration files v1 (D1)", () => {
  for (const [sensor, chip] of [["bme688", "chip-a"], ["bme688", "chip-sintetico"], ["bmm350", "chip-a"], ["bmm350", "chip-sintetico"]] as const) {
    it(`${sensor}/${chip}: the coefficients are what its crudo decodes to`, () => {
      const cal = pack<CalibrationLike & { coeficientes: Record<string, number> }>(`${sensor}/calibracion/${chip}.json`);
      const raw = decodeCrudo(cal);
      const expected: Record<string, number> =
        sensor === "bme688"
          ? { ...bme688CalibrationFromRegisters(Object.fromEntries(Object.entries(raw.registros ?? {}).map(([r, v]) => [Number.parseInt(r, 16), v]))) }
          : bmm350CoefficientRecord(bmm350Coefficients(raw.otp ?? []));
      expect(Object.keys(cal.coeficientes).sort()).toEqual(Object.keys(expected).sort());
      for (const [k, v] of Object.entries(expected)) expect(cal.coeficientes[k], k).toBeCloseTo(v, 9);
    });
  }
});
