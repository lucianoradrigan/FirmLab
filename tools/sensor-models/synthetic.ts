// Etapa 17.2: the synthetic sensor models, one per type for the BMI270, BME688 and BMM350, and
// two synthetic chip calibrations. They stand in until the IM-V2 bench delivers real ones (Part
// C replaces them). Everything is generated from fixed seeds, so running this again writes the
// same files:
//
//   node tools/sensor-models/synthetic.ts        (Node ≥ 24, from the repo's root)
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { calibrationBlocks } from "../../packages/pack-schema/src/sensor-model.ts";
import {
  Bme688,
  type Bme688Calibration,
  bmm350CoefficientRecord,
  bmm350Coefficients,
  bmm350Raw,
  seededGaussian,
} from "../../packages/sim-core/src/sensors/index.ts";

const root = resolve(import.meta.dirname, "../..");
const write = (rel: string, text: string) => {
  const path = resolve(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
const round = (v: number, d: number) => Number(v.toFixed(d));

const ORIGIN = { placa: "sintetico", chip: "chip-sintetico", capturas: [], autores: ["FirmLab"], licencia: "CC0-1.0" };
const NOTE = {
  es: "Modelo sintético: no salió de una medición. Lo reemplazan los modelos reales del banco IM‑V2.",
  en: "Synthetic model: not from a measurement. The IM‑V2 bench's real models replace it.",
};

interface Def {
  sensor: string;
  tipo: string;
  escenario: string;
  name: { es: string; en: string };
  what: { es: string; en: string };
  magnitudes: object[];
  calibracion?: string;
  parametros: object;
  csv?: string;
}

function model(d: Def): void {
  const id = `${d.sensor}-${d.tipo}-sintetico`;
  const dir = `packs/components/${d.sensor}/models/${id}`;
  write(`${dir}/model.json`, json({
    $schema: "../../../../../packages/pack-schema/schema/sensor-model.schema.json",
    formato: 1,
    id,
    sensor: d.sensor,
    tipo: d.tipo,
    sintetico: true,
    nombre: { es: `${d.name.es} (sintético)`, en: `${d.name.en} (synthetic)` },
    descripcion: { es: `${d.what.es} ${NOTE.es}`, en: `${d.what.en} ${NOTE.en}` },
    origen: { ...ORIGIN, escenario: d.escenario },
    magnitudes: d.magnitudes,
    calibracion: d.calibracion ?? null,
    parametros: d.parametros,
  }));
  if (d.csv) write(`${dir}/data.csv`, d.csv);
}

// ---------------------------------------------------------------- calibrations

/** A BME688 calibration unlike the register model's default, so a test sees which one is used. */
const BME_CAL: Bme688Calibration = {
  t1: 25700, t2: 26700, t3: 3,
  p1: 36800, p2: -10550, p3: 88, p4: 6900, p5: -110, p6: 30, p7: 38, p8: -3600, p9: -3000, p10: 30,
  h1: 790, h2: 1000, h3: 0, h4: 45, h5: 20, h6: 120, h7: -100,
  g1: -30, g2: -11000, g3: 18, resHeatVal: 33, resHeatRange: 1,
};
function bmeRegisters(k: Bme688Calibration): Record<string, number> {
  const out: Record<number, number> = {};
  const le16 = (r: number, v: number) => {
    out[r] = v & 0xff;
    out[r + 1] = (v >> 8) & 0xff;
  };
  const b = (r: number, v: number) => {
    out[r] = v & 0xff;
  };
  le16(0x8a, k.t2); b(0x8c, k.t3);
  le16(0x8e, k.p1); le16(0x90, k.p2); b(0x92, k.p3); le16(0x94, k.p4); le16(0x96, k.p5);
  b(0x98, k.p7); b(0x99, k.p6); le16(0x9c, k.p8); le16(0x9e, k.p9); b(0xa0, k.p10);
  b(0xe1, k.h2 >> 4); b(0xe2, ((k.h2 & 0x0f) << 4) | (k.h1 & 0x0f)); b(0xe3, k.h1 >> 4);
  b(0xe4, k.h3); b(0xe5, k.h4); b(0xe6, k.h5); b(0xe7, k.h6); b(0xe8, k.h7);
  le16(0xe9, k.t1); le16(0xeb, k.g2); b(0xed, k.g1); b(0xee, k.g3);
  b(0x00, k.resHeatVal); b(0x02, k.resHeatRange << 4);
  const hex = (n: number) => `0x${n.toString(16).padStart(2, "0")}`;
  return Object.fromEntries(Object.entries(out).sort(([a], [b2]) => Number(a) - Number(b2)).map(([r, v]) => [hex(Number(r)), v]));
}
write("packs/components/bme688/calibracion/chip-sintetico.json", json({
  $schema: "../../../../packages/pack-schema/schema/calibration.schema.json",
  formato: 1,
  sensor: "bme688",
  chip: "chip-sintetico",
  fuente: "nvm",
  metodo: "Sintética (tools/sensor-models/synthetic.ts): bytes de NVM plausibles, no leídos de un chip.",
  crudo: calibrationBlocks(Object.fromEntries(Object.entries(bmeRegisters(BME_CAL)).map(([r, v]) => [Number.parseInt(r, 16), v])), 8),
  coeficientes: { ...BME_CAL },
  autores: ["FirmLab"],
  licencia: "CC0-1.0",
}));

/** BMM350 OTP words with offsets, sensitivities, drifts and cross-axis terms (bmm350.c apply_otp). */
const OTP = Array.from({ length: 32 }, () => 0);
const s8 = (v: number) => v & 0xff;
OTP[0x0d] = (s8(6) << 8) | s8(-4); // sens T, offset T
OTP[0x0e] = (0xf << 12) | 3; // offset X = 3; bits 15:12 are offset Y's bits 11:8
OTP[0x0f] = 0xfe; // offset Y's low byte (offset Y = 0xFFE = −2); bits 11:8 are offset Z's
OTP[0x10] = (s8(5) << 8) | 5; // sens X, offset Z's low byte (offset Z = 5)
OTP[0x11] = (s8(-3) << 8) | s8(4); // sens Z, sens Y
OTP[0x12] = (s8(12) << 8) | s8(-6); // tcs X, tco X
OTP[0x13] = (s8(-8) << 8) | s8(5); // tcs Y, tco Y
OTP[0x14] = (s8(10) << 8) | s8(3); // tcs Z, tco Z
OTP[0x15] = (s8(-9) << 8) | s8(7); // cross yx, xy
OTP[0x16] = (s8(4) << 8) | s8(-5); // cross zy, zx
OTP[0x18] = (256 & 0xffff); // dut_t0 = 23.5 °C
write("packs/components/bmm350/calibracion/chip-sintetico.json", json({
  $schema: "../../../../packages/pack-schema/schema/calibration.schema.json",
  formato: 1,
  sensor: "bmm350",
  chip: "chip-sintetico",
  fuente: "otp",
  metodo: "Sintética (tools/sensor-models/synthetic.ts): palabras de OTP plausibles (0x0D–0x18), no leídas de un chip.",
  crudo: calibrationBlocks(Object.fromEntries(OTP.map((w, i) => [i, w]).filter(([i]) => (i ?? 0) >= 0x0d && (i ?? 0) <= 0x18)), 16),
  coeficientes: bmm350CoefficientRecord(bmm350Coefficients(OTP)),
  autores: ["FirmLab"],
  licencia: "CC0-1.0",
}));

// ---------------------------------------------------------------- BMI270

const ACC_LSB = 4096; // ±8 g
const GYR_LSB = 65.536; // ±500 dps
const bmiMagnitudes = (withColumns: boolean) => [
  ...["x", "y", "z"].map((a) => ({ nombre: `acc_${a}`, unidad: "g", registro: `acc_${a}_raw`, escala_lsb_por_unidad: ACC_LSB, ...(withColumns ? { columna: `acc_${a}_g` } : {}) })),
  ...["x", "y", "z"].map((a) => ({ nombre: `gyr_${a}`, unidad: "dps", registro: `gyr_${a}_raw`, escala_lsb_por_unidad: GYR_LSB, ...(withColumns ? { columna: `gyr_${a}_dps` } : {}) })),
];
{
  const g = seededGaussian(270);
  const rate = 50;
  const cols = ["t_s", ...["x", "y", "z"].flatMap((a) => [`acc_${a}_raw`, `acc_${a}_g`]), ...["x", "y", "z"].flatMap((a) => [`gyr_${a}_raw`, `gyr_${a}_dps`])];
  const rows = [cols.join(",")];
  for (let i = 0; i < 20 * rate; i++) {
    const t = i / rate;
    // Shaking along X at ~3 Hz for 2 s, then 1 s still, over and over.
    const on = t % 3 < 2 ? 1 : 0;
    const acc = [on * 1.6 * Math.sin(2 * Math.PI * 3 * t) + 0.004 * g(), on * 0.3 * Math.sin(2 * Math.PI * 3 * t + 1) + 0.004 * g(), 1 + on * 0.2 * Math.cos(2 * Math.PI * 6 * t) + 0.004 * g()];
    const gyr = [on * 40 * Math.cos(2 * Math.PI * 3 * t) + 0.1 * g(), on * 120 * Math.sin(2 * Math.PI * 3 * t) + 0.1 * g(), on * 15 * Math.sin(2 * Math.PI * 1.5 * t) + 0.1 * g()];
    const cells = [round(t, 3), ...acc.flatMap((v) => [Math.round(v * ACC_LSB), round(Math.round(v * ACC_LSB) / ACC_LSB, 5)]), ...gyr.flatMap((v) => [Math.round(v * GYR_LSB), round(Math.round(v * GYR_LSB) / GYR_LSB, 3)])];
    rows.push(cells.join(","));
  }
  model({
    sensor: "bmi270", tipo: "reproduccion", escenario: "agitar",
    name: { es: "BMI270 agitado", en: "BMI270 shaken" },
    what: { es: "Una placa agitada a unos 3 Hz durante 2 s, quieta 1 s, en bucle (20 s a 50 Hz).", en: "A board shaken at about 3 Hz for 2 s, still for 1 s, looped (20 s at 50 Hz)." },
    magnitudes: bmiMagnitudes(true),
    parametros: { archivo: "data.csv", columnas: cols, bucle: true },
    csv: `${rows.join("\n")}\n`,
  });
}
model({
  sensor: "bmi270", tipo: "ruido-deriva", escenario: "quieto",
  name: { es: "BMI270 quieto", en: "BMI270 at rest" },
  what: { es: "El valor que fijas, más un ruido y una deriva del orden de los de la hoja de datos.", en: "The value you set, plus noise and drift of the order of the datasheet's." },
  magnitudes: bmiMagnitudes(false),
  parametros: {
    frecuencia_hz: 100,
    magnitudes: {
      acc_x: { sesgo: 0.004, ruido_blanco_sd: 0.0016, ar1_phi: 0.1, paseo_aleatorio_sd: 0.00002 },
      acc_y: { sesgo: -0.006, ruido_blanco_sd: 0.0016, ar1_phi: 0.1, paseo_aleatorio_sd: 0.00002 },
      acc_z: { sesgo: 0.012, ruido_blanco_sd: 0.0018, ar1_phi: 0.1, paseo_aleatorio_sd: 0.00002, coef_temperatura: 0.0002, temp_ref_c: 25 },
      gyr_x: { sesgo: 0.3, ruido_blanco_sd: 0.07, ar1_phi: 0.2, paseo_aleatorio_sd: 0.002 },
      gyr_y: { sesgo: -0.2, ruido_blanco_sd: 0.07, ar1_phi: 0.2, paseo_aleatorio_sd: 0.002 },
      gyr_z: { sesgo: 0.1, ruido_blanco_sd: 0.07, ar1_phi: 0.2, paseo_aleatorio_sd: 0.002, coef_temperatura: 0.015, temp_ref_c: 25 },
    },
  },
});
model({
  sensor: "bmi270", tipo: "respuesta", escenario: "golpecito",
  name: { es: "BMI270 con un golpecito", en: "BMI270 tapped" },
  what: { es: "Un golpecito sobre la mesa: una oscilación amortiguada, sobre todo en Z.", en: "A tap on the table: a damped oscillation, mostly on Z." },
  magnitudes: bmiMagnitudes(false),
  parametros: {
    evento: "golpe",
    magnitudes: {
      acc_x: { forma: "impulso", ganancia: 0.15, tau_s: 0.004, zeta: 0.08 },
      acc_y: { forma: "impulso", ganancia: 0.1, tau_s: 0.004, zeta: 0.08 },
      acc_z: { forma: "impulso", ganancia: 0.9, tau_s: 0.003, zeta: 0.06 },
      gyr_x: { forma: "impulso", ganancia: 6, tau_s: 0.005, zeta: 0.1 },
      gyr_y: { forma: "impulso", ganancia: 4, tau_s: 0.005, zeta: 0.1 },
      gyr_z: { forma: "impulso", ganancia: 1, tau_s: 0.005, zeta: 0.1 },
    },
  },
});
{
  const points: number[][] = [];
  for (let deg = 0; deg <= 360; deg += 30) {
    const r = (deg * Math.PI) / 180;
    points.push([deg, round(Math.sin(r), 4), round(Math.cos(r), 4)]);
  }
  model({
    sensor: "bmi270", tipo: "tabla", escenario: "giro-x",
    name: { es: "BMI270 girando en X", en: "BMI270 turning about X" },
    what: { es: "La gravedad en Y y Z según el ángulo de giro en torno a X (cada 30°, interpolado).", en: "Gravity on Y and Z by the angle about X (every 30°, interpolated)." },
    magnitudes: [
      { nombre: "acc_y", unidad: "g", registro: "acc_y_raw", escala_lsb_por_unidad: ACC_LSB },
      { nombre: "acc_z", unidad: "g", registro: "acc_z_raw", escala_lsb_por_unidad: ACC_LSB },
    ],
    parametros: { entrada: { nombre: "angulo", unidad: "deg", min: 0, max: 360, ciclica: true }, puntos: points },
  });
}

// ---------------------------------------------------------------- BME688

const bmeMagnitudes = [
  { nombre: "temp", unidad: "°C", registro: "adc_temp" },
  { nombre: "press", unidad: "hPa", registro: "adc_press" },
  { nombre: "hum", unidad: "%RH", registro: "adc_hum" },
  { nombre: "gas", unidad: "ohm", registro: "adc_gas" },
];
{
  const g = seededGaussian(688);
  const chip = new Bme688(0x77, BME_CAL);
  const measure = (celsius: number, hpa: number, rh: number, gasOhm: number) => {
    chip.setEnvironment({ celsius, hpa, rh, gasOhm });
    for (const [reg, v] of [[0x71, 0x20], [0x74, 0x01]] as const) {
      chip.begin(true);
      chip.write(reg);
      chip.write(v);
      chip.end();
    }
    const p = (chip.peek(0x1f) << 12) | (chip.peek(0x20) << 4) | (chip.peek(0x21) >> 4);
    const t = (chip.peek(0x22) << 12) | (chip.peek(0x23) << 4) | (chip.peek(0x24) >> 4);
    const h = (chip.peek(0x25) << 8) | chip.peek(0x26);
    const gas = (chip.peek(0x2c) << 2) | (chip.peek(0x2d) >> 6);
    return { t, p, h, gas, range: chip.peek(0x2d) & 0x0f };
  };
  const cols = ["t_s", "adc_temp", "temp_c", "adc_press", "press_hpa", "adc_hum", "hum_rh", "adc_gas", "gas_range", "gas_ohm"];
  const rows = [cols.join(",")];
  // Ten minutes after power-up, one sample every 3 s: the die warms up and the gas sensor settles.
  for (let i = 0; i < 200; i++) {
    const t = i * 3;
    const celsius = 21 + 3.5 * (1 - Math.exp(-t / 150)) + 0.02 * g();
    const hpa = 1009.4 + 0.02 * g();
    const rh = 48 - 6 * (1 - Math.exp(-t / 150)) + 0.1 * g();
    const gasOhm = 8000 + 112000 * (1 - Math.exp(-t / 120)) + 800 * g();
    const r = measure(celsius, hpa, rh, gasOhm);
    rows.push([t, r.t, round(celsius, 2), r.p, round(hpa, 2), r.h, round(rh, 2), r.gas, r.range, Math.round(gasOhm)].join(","));
  }
  model({
    sensor: "bme688", tipo: "reproduccion", escenario: "encendido-frio",
    name: { es: "BME688 recién encendido", en: "BME688 just powered up" },
    what: { es: "Los primeros 10 minutos: el chip se calienta y el sensor de gas se asienta. Trae los registros crudos y la calibración de su chip (sintética).", en: "The first 10 minutes: the chip warms up and the gas sensor settles. It keeps the raw registers and its chip's (synthetic) calibration." },
    magnitudes: bmeMagnitudes,
    calibracion: "calibracion/chip-sintetico.json",
    parametros: { archivo: "data.csv", columnas: cols, bucle: true },
    csv: `${rows.join("\n")}\n`,
  });
}
model({
  sensor: "bme688", tipo: "ruido-deriva", escenario: "reposo",
  name: { es: "BME688 en reposo", en: "BME688 at rest" },
  what: { es: "El valor que fijas, más el ruido de una oficina tranquila.", en: "The value you set, plus the noise of a quiet office." },
  magnitudes: bmeMagnitudes.map(({ nombre, unidad, registro }) => ({ nombre, unidad, registro })),
  parametros: {
    frecuencia_hz: 1,
    magnitudes: {
      temp: { sesgo: 0.2, ruido_blanco_sd: 0.01, ar1_phi: 0.6, paseo_aleatorio_sd: 0.004 },
      press: { sesgo: 0, ruido_blanco_sd: 0.012, ar1_phi: 0.3, paseo_aleatorio_sd: 0.002 },
      hum: { sesgo: -0.5, ruido_blanco_sd: 0.05, ar1_phi: 0.7, paseo_aleatorio_sd: 0.01 },
      gas: { sesgo: 0, ruido_blanco_sd: 600, ar1_phi: 0.8, paseo_aleatorio_sd: 50 },
    },
  },
});
model({
  sensor: "bme688", tipo: "respuesta", escenario: "soplido",
  name: { es: "BME688 con un soplido", en: "BME688 blown on" },
  what: { es: "Un soplido de 2 s: la humedad sube y baja, la temperatura apenas, el gas cae.", en: "A 2 s blow: humidity rises and falls, temperature barely, gas drops." },
  magnitudes: bmeMagnitudes.map(({ nombre, unidad, registro }) => ({ nombre, unidad, registro })),
  parametros: {
    evento: "soplar",
    magnitudes: {
      temp: { forma: "primer-orden", ganancia: 0.8, tau_s: 6, duracion_s: 2 },
      press: { forma: "primer-orden", ganancia: 0.05, tau_s: 0.5, duracion_s: 2 },
      hum: { forma: "primer-orden", ganancia: 25, tau_s: 3, duracion_s: 2, retardo_s: 0.3 },
      gas: { forma: "primer-orden", ganancia: -15000, tau_s: 8, duracion_s: 2, retardo_s: 0.5 },
    },
  },
});
{
  // The standard atmosphere (ISO 2533): p = 1013.25 · (1 − 2.25577e-5 · h)^5.25588.
  const points: number[][] = [];
  for (let h = 0; h <= 3000; h += 250) points.push([h, round(1013.25 * (1 - 2.25577e-5 * h) ** 5.25588, 2)]);
  model({
    sensor: "bme688", tipo: "tabla", escenario: "altura",
    name: { es: "BME688 a distintas alturas", en: "BME688 at different heights" },
    what: { es: "La presión según la altura sobre el mar (atmósfera estándar, cada 250 m).", en: "Pressure by height above sea level (standard atmosphere, every 250 m)." },
    magnitudes: [{ nombre: "press", unidad: "hPa", registro: "adc_press" }],
    parametros: { entrada: { nombre: "altura", unidad: "m", min: 0, max: 3000 }, puntos: points },
  });
}

// ---------------------------------------------------------------- BMM350

const bmmMagnitudes = [
  ...["x", "y", "z"].map((a) => ({ nombre: `mag_${a}`, unidad: "uT", registro: `mag_${a}_raw` })),
  { nombre: "temp", unidad: "°C", registro: "temp_raw" },
];
{
  const g = seededGaussian(350);
  const k = bmm350Coefficients(OTP);
  const cols = ["t_s", "mag_x_raw", "mag_x_ut", "mag_y_raw", "mag_y_ut", "mag_z_raw", "mag_z_ut", "temp_raw", "temp_c"];
  const rows = [cols.join(",")];
  // One slow turn on the table in 36 s (10 Hz): the horizontal field (25 µT) goes round.
  for (let i = 0; i < 360; i++) {
    const t = i / 10;
    const a = (2 * Math.PI * t) / 36;
    const field = [25 * Math.cos(a) + 0.15 * g(), -25 * Math.sin(a) + 0.15 * g(), -38 + 0.15 * g()];
    const celsius = 24 + 0.03 * g();
    const raw = bmm350Raw(k, field, celsius).map(Math.round);
    rows.push([round(t, 1), raw[0], round(field[0] ?? 0, 3), raw[1], round(field[1] ?? 0, 3), raw[2], round(field[2] ?? 0, 3), raw[3], round(celsius, 2)].join(","));
  }
  model({
    sensor: "bmm350", tipo: "reproduccion", escenario: "giro-horizontal",
    name: { es: "BMM350 en un giro sobre la mesa", en: "BMM350 turned on the table" },
    what: { es: "Una vuelta lenta en 36 s: el campo horizontal da la vuelta. Trae los registros crudos y la OTP de su chip (sintética).", en: "One slow turn in 36 s: the horizontal field goes round. It keeps the raw registers and its chip's (synthetic) OTP." },
    magnitudes: bmmMagnitudes,
    calibracion: "calibracion/chip-sintetico.json",
    parametros: { archivo: "data.csv", columnas: cols, bucle: true },
    csv: `${rows.join("\n")}\n`,
  });
}
model({
  sensor: "bmm350", tipo: "ruido-deriva", escenario: "quieto",
  name: { es: "BMM350 quieto", en: "BMM350 at rest" },
  what: { es: "El campo que fijas, más el ruido de un magnetómetro quieto.", en: "The field you set, plus the noise of a still magnetometer." },
  magnitudes: bmmMagnitudes,
  parametros: {
    frecuencia_hz: 25,
    magnitudes: {
      mag_x: { sesgo: 0.6, ruido_blanco_sd: 0.12, ar1_phi: 0.2, paseo_aleatorio_sd: 0.005 },
      mag_y: { sesgo: -0.4, ruido_blanco_sd: 0.12, ar1_phi: 0.2, paseo_aleatorio_sd: 0.005 },
      mag_z: { sesgo: 1.1, ruido_blanco_sd: 0.16, ar1_phi: 0.2, paseo_aleatorio_sd: 0.005 },
      temp: { sesgo: 0, ruido_blanco_sd: 0.02, ar1_phi: 0.5, paseo_aleatorio_sd: 0.001 },
    },
  },
});
model({
  sensor: "bmm350", tipo: "respuesta", escenario: "iman-cerca",
  name: { es: "BMM350 con un imán cerca", en: "BMM350 with a magnet near" },
  what: { es: "Un imán que se acerca 3 s y se aleja: el campo salta, sobre todo en X.", en: "A magnet brought near for 3 s, then away: the field jumps, mostly on X." },
  magnitudes: bmmMagnitudes.slice(0, 3),
  parametros: {
    evento: "iman",
    magnitudes: {
      mag_x: { forma: "segundo-orden", ganancia: 180, tau_s: 0.15, zeta: 0.9, duracion_s: 3 },
      mag_y: { forma: "segundo-orden", ganancia: -60, tau_s: 0.15, zeta: 0.9, duracion_s: 3 },
      mag_z: { forma: "segundo-orden", ganancia: 40, tau_s: 0.15, zeta: 0.9, duracion_s: 3 },
    },
  },
});
{
  const points: number[][] = [];
  for (let deg = 0; deg <= 360; deg += 30) {
    const r = (deg * Math.PI) / 180;
    points.push([deg, round(25 * Math.cos(r), 2), round(-25 * Math.sin(r), 2)]);
  }
  model({
    sensor: "bmm350", tipo: "tabla", escenario: "giro-horizontal",
    name: { es: "BMM350 como brújula", en: "BMM350 as a compass" },
    what: { es: "El campo horizontal según el rumbo (cada 30°, interpolado): para probar una brújula.", en: "The horizontal field by heading (every 30°, interpolated): to try a compass." },
    magnitudes: bmmMagnitudes.slice(0, 2),
    parametros: { entrada: { nombre: "rumbo", unidad: "deg", min: 0, max: 360, ciclica: true }, puntos: points },
  });
}
console.log("synthetic sensor models written");
