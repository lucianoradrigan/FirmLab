import { describe, expect, it } from "vitest";
import { fitNoise, fitResponse, fitTable, holdout, metricsOf, pick, predict, rateOf, verdictOf } from "./fit.ts";
import { type ModelSpec, SensorModelEngine } from "./model-engine.ts";
import { seededGaussian } from "./stats.ts";

// Etapa 17.6: the browser fits a model to a capture; here, to captures made by the engine itself
// with known parameters, which the fit must find again.

const spec = (tipo: ModelSpec["tipo"], parametros: unknown, names = ["temp"]): ModelSpec => ({
  id: "x",
  sensor: "bme688",
  tipo,
  origen: { capturas: ["c"] },
  magnitudes: names.map((nombre) => ({ nombre, unidad: "u" })),
  calibracion: null,
  parametros,
});

function capture(model: ModelSpec, seconds: number, rate: number, base: Record<string, number>, seed = 7) {
  const e = new SensorModelEngine(model, { seed });
  e.setBase(base);
  const t: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < seconds * rate; i++) {
    t.push(i / rate);
    y.push(e.sample(i / rate).values["temp"] ?? 0);
  }
  return { t, y };
}

describe("fitting a model to a capture (Etapa 17.6)", () => {
  it("holds out the end in time for noise, and spread samples for the others", () => {
    expect(holdout(10, "time")).toEqual({ fit: [0, 1, 2, 3, 4, 5, 6], check: [7, 8, 9] });
    expect(holdout(8, "spread", 0.25).check).toEqual([3, 7]);
    expect(rateOf([0, 0.01, 0.02, 0.03, 0.05])).toBeCloseTo(100, 6);
  });

  it("ruido-deriva: finds the noise SD, the AR(1) and the random walk", () => {
    const truth = { sesgo: 0, ruido_blanco_sd: 0.02, ar1_phi: 0.6, paseo_aleatorio_sd: 0.002 };
    const { y } = capture(spec("ruido-deriva", { frecuencia_hz: 50, magnitudes: { temp: truth } }), 1200, 50, { temp: 22 });
    const fit = fitNoise(y, 50);
    expect(fit.media).toBeCloseTo(22, 0);
    expect(fit.ruido_blanco_sd).toBeGreaterThan(0.018);
    expect(fit.ruido_blanco_sd).toBeLessThan(0.022);
    expect(fit.ar1_phi).toBeGreaterThan(0.55);
    expect(fit.ar1_phi).toBeLessThan(0.65);
    expect(fit.paseo_aleatorio_sd).toBeGreaterThan(0.0008);
    expect(fit.paseo_aleatorio_sd).toBeLessThan(0.004);
  });

  it("ruido-deriva of white noise: φ near 0, no walk to speak of, and a good verdict against itself", () => {
    const g = seededGaussian(3);
    const y = Array.from({ length: 6000 }, () => 10 + 0.5 * g());
    const fit = fitNoise(y, 100);
    expect(fit.ar1_phi).toBeLessThan(0.05);
    expect(fit.ruido_blanco_sd).toBeCloseTo(0.5, 1);
    const { fit: f, check } = holdout(y.length, "time");
    const model = spec("ruido-deriva", { frecuencia_hz: 100, magnitudes: { temp: fitNoise(pick(y, f), 100) } });
    const t = y.map((_, i) => i / 100);
    const p = predict(model, pick(t, check), { base: { temp: fit.media }, seed: 5 })["temp"] ?? [];
    const m = metricsOf(pick(y, check), p, 100);
    expect(m.razon_sd).toBeGreaterThan(0.9);
    expect(m.razon_sd).toBeLessThan(1.1);
    expect(m.razon_allan_1s).toBeUndefined();
    expect(verdictOf("ruido-deriva", m, pick(y, check))).toBe("bueno");
    // A long capture is judged on its Allan deviation too.
    const long = Array.from({ length: 30000 }, () => 10 + 0.5 * g());
    const h = holdout(long.length, "time");
    const lt = long.map((_, i) => i / 100);
    const lp = predict(model, pick(lt, h.check), { base: { temp: 10 }, seed: 6 })["temp"] ?? [];
    const lm = metricsOf(pick(long, h.check), lp, 100);
    expect(lm.razon_allan_1s).toBeGreaterThan(0.8);
    expect(lm.razon_allan_1s).toBeLessThan(1.25);
  });

  it("respuesta: gain, time constant and length of a blow, by least squares", () => {
    const model = spec("respuesta", { magnitudes: { temp: { forma: "primer-orden", ganancia: 15, tau_s: 3, duracion_s: 4 } } });
    const e = new SensorModelEngine(model, { seed: 1 });
    e.setBase({ temp: 45 });
    const g = seededGaussian(9);
    const t: number[] = [];
    const y: number[] = [];
    for (let i = 0; i < 300; i++) {
      const ti = i / 10;
      if (i === 50) e.trigger();
      t.push(ti);
      y.push((e.sample(ti).values["temp"] ?? 0) + 0.05 * g());
    }
    const fit = fitResponse(t, y);
    expect(fit.base).toBeCloseTo(45, 1);
    expect(fit.start).toBeGreaterThan(4.5);
    expect(fit.start).toBeLessThan(5.3);
    expect(fit.params.ganancia).toBeGreaterThan(13);
    expect(fit.params.ganancia).toBeLessThan(17);
    expect(fit.params.tau_s).toBeGreaterThan(2.3);
    expect(fit.params.tau_s).toBeLessThan(3.8);
    const fitted = spec("respuesta", { magnitudes: { temp: fit.params } });
    const { check } = holdout(t.length, "spread");
    const p = predict(fitted, pick(t, check), { base: { temp: fit.base }, start: fit.start })["temp"] ?? [];
    const m = metricsOf(pick(y, check), p, 10 / 3);
    expect(verdictOf("respuesta", m, pick(y, check))).toBe("bueno");
    // A flat line instead of the model is poor.
    expect(verdictOf("respuesta", metricsOf(pick(y, check), p.map(() => 45), 10 / 3), pick(y, check))).toBe("pobre");
  });

  it("tabla: averaged points over the input's range", () => {
    const x = Array.from({ length: 720 }, (_, i) => i / 2);
    const y = x.map((a) => 30 * Math.cos((a * Math.PI) / 180));
    const points = fitTable(x, y, 12);
    expect(points).toHaveLength(12);
    expect(points[0]?.[0]).toBeCloseTo(14.75, 1);
    expect(points[0]?.[1]).toBeGreaterThan(28);
    expect(points[6]?.[1]).toBeLessThan(-28);
    const model = spec("tabla", { entrada: { nombre: "angulo", unidad: "deg", min: 0, max: 360, ciclica: true }, puntos: points });
    const { check } = holdout(x.length, "spread");
    const p = predict(model, pick(x, check), { input: pick(x, check) })["temp"] ?? [];
    expect(verdictOf("tabla", metricsOf(pick(y, check), p, 1), pick(y, check))).toBe("bueno");
  });
});
