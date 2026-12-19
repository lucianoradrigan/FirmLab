// B.4: ¿el modelo de sim-core, con la calibración leída del chip, da los mismos valores que
// reportó la placa a partir de los mismos ADC crudos?
//
// Etapa 18.8: API nueva (contrato v2, formato D1). La calibración se arma desde los bytes leídos
// (`crudo`, con decodeCrudo y bme688CalibrationFromRegisters) y se comprueba que coincida con
// `coeficientes`; así se prueba también el archivo. sim-core viene de FIRMLAB (por defecto
// /firmlab, la raíz de un FirmLab de la Etapa 18 o posterior); vendor/firmlab (42c3522) es
// anterior al formato D1 y ya no sirve.
//
// Uso (contenedor node:24.14.0-slim, el banco montado en /banco y FirmLab en /firmlab, solo lectura):
//   node /banco/herramientas/probar_simcore_bme688.mjs <calibracion.json> <data.csv> [<data.csv> ...]
import { readFileSync } from "node:fs";

const firmlab = process.env.FIRMLAB ?? "/firmlab";
const sensors = `${firmlab}/packages/sim-core/src/sensors`;
const { bme688CalibrationFromCoefficients, bme688CalibrationFromRegisters, bme688Gas, bme688Humidity, bme688Pressure, bme688Temperature } =
  await import(`${sensors}/bme688.ts`);
const { decodeCrudo } = await import(`${sensors}/model-binding.ts`);

const [calPath, ...csvs] = process.argv.slice(2);
const cal = JSON.parse(readFileSync(calPath, "utf8"));
if (cal.formato !== 1 || !Array.isArray(cal.crudo)) throw new Error(`${calPath}: no es una calibración del formato D1 (contrato v2)`);
const registros = decodeCrudo(cal).registros ?? {};
const k = bme688CalibrationFromRegisters(Object.fromEntries(Object.entries(registros).map(([r, v]) => [Number(r), v])));
const desdeCoef = bme688CalibrationFromCoefficients(cal.coeficientes);
const coefDistintos = Object.keys(k).filter((n) => k[n] !== desdeCoef[n]);
let filas = 0;
const dif = { temp: [], press: [], hum: [], gas: [] };
for (const ruta of csvs) {
  const [cab, ...lineas] = readFileSync(ruta, "utf8").trim().split(/\r?\n/);
  const col = Object.fromEntries(cab.split(",").map((c, i) => [c, i]));
  for (const l of lineas) {
    const v = l.split(",");
    const n = (c) => Number(v[col[c]]);
    // Columnas del contrato (adc_temp…, press_hpa); se aceptan también las antiguas (temp_adc…, press_pa).
    const adc = (q) => (`adc_${q}` in col ? n(`adc_${q}`) : n(`${q}_adc`));
    const { centi, tFine } = bme688Temperature(k, adc("temp"));
    const pa = bme688Pressure(k, tFine, adc("press"));
    const mpct = bme688Humidity(k, tFine, adc("hum"));
    const placaPa = "press_hpa" in col ? Math.round(n("press_hpa") * 100) : n("press_pa");
    const placa = { t: Math.round(n("temp_c") * 100), p: placaPa, h: Math.round(n("hum_pct") * 1000), g: n("gas_ohm") };
    filas++;
    if (centi !== placa.t) dif.temp.push([ruta, n("seq"), centi, placa.t]);
    if (pa !== placa.p) dif.press.push([ruta, n("seq"), pa, placa.p]);
    if (mpct !== placa.h) dif.hum.push([ruta, n("seq"), mpct, placa.h]);
    if (n("gas_valid") && n("heat_stab")) {
      const g = bme688Gas(adc("gas"), n("gas_range"));
      if (g !== placa.g) dif.gas.push([ruta, n("seq"), g, placa.g]);
    }
  }
}
console.log(JSON.stringify({ filas, coeficientes_distintos_del_crudo: coefDistintos, diferencias: Object.fromEntries(Object.entries(dif).map(([q, d]) => [q, { n: d.length, ejemplos: d.slice(0, 5) }])) }, null, 1));
