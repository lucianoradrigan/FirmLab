import { C_DRIVERS, hex, ID_REGISTER, type PartPlan, upper } from "./plan";

// Etapa 20.4: the I²C parts in C, for ESP-IDF and the Uno alike. Both hand the drivers of the block
// library a sensor_bus_t (ESP-IDF: the firmlab-i2c block; the Uno: Wire), so the same driver, with
// the waits its chip needs (Etapa 18: reset, measurement, data ready), runs on both. A part without
// a driver gets its identity register read: it proves the wire and the address. All output goes
// through say(), a printf the platform defines; only integers, so it also runs on an 8-bit AVR.

export interface CSensors {
  readonly includes: string[];
  readonly globals: string[];
  /** Inside the setup function; `bus` is a `const sensor_bus_t *`. */
  readonly init: string[];
  /** Inside the loop. */
  readonly read: string[];
  /** Blocks the drivers come from. */
  readonly blocks: string[];
  /** Expressions for the telemetry message, when a part gives them. */
  readonly telemetry: { readonly temperature?: string; readonly humidity?: string; readonly pressure?: string; readonly acc?: string };
}

const ADDR = (p: PartPlan) => `${upper(p.name)}_ADDR`;

export function cSensors(parts: readonly PartPlan[]): CSensors {
  const out: CSensors = { includes: [], globals: [], init: [], read: [], blocks: [], telemetry: {} };
  const t = out.telemetry as { temperature?: string; humidity?: string; pressure?: string; acc?: string };
  for (const p of parts.filter((x) => x.role === "i2c")) {
    const n = p.name;
    const driver = C_DRIVERS[p.module];
    if (driver && !out.blocks.includes(driver)) out.blocks.push(driver);
    switch (p.module) {
      case "bme688":
        out.includes.push(`#include "bme688.h"`);
        out.globals.push(`static bme688_t ${n};`, `static bool ${n}_ok;`, `static bme688_reading_t ${n}_r;`);
        out.init.push(
          `    /* BME688: sobremuestreo x2/x4/x1 y el calefactor a 300 °C por 100 ms. bme688_init lee el`,
          `     * chip_id, lo reinicia (espera los 10 ms que pide) y lee la calibración de fábrica. */`,
          `    const bme688_settings_t ${n}_cfg = {.os_temp = 2, .os_press = 4, .os_hum = 1, .heater_temp_c = 300, .heater_ms = 100};`,
          `    ${n}_ok = bme688_init(&${n}, bus, ${ADDR(p)}, &${n}_cfg) == SENSOR_OK;`,
          `    say("${n}: %s\\n", ${n}_ok ? "listo" : "no responde (revisa SDA, SCL y la dirección)");`,
        );
        out.read.push(
          `    /* Modo forzado: una medición (unos 120 ms con el calefactor) y bme688_read espera new_data`,
          `     * en vez de leer a ciegas. */`,
          `    if (${n}_ok && bme688_read(&${n}, &${n}_r) == SENSOR_OK) {`,
          `        say("${n}: %ld.%02ld C  %ld Pa  %ld.%03ld %%HR\\n", (long)(${n}_r.temperature_cc / 100), (long)((${n}_r.temperature_cc < 0 ? -${n}_r.temperature_cc : ${n}_r.temperature_cc) % 100),`,
          `            (long)${n}_r.pressure_pa, (long)(${n}_r.humidity_mpct / 1000), (long)(${n}_r.humidity_mpct % 1000));`,
          `    }`,
        );
        t.temperature ??= `${n}_r.temperature_cc / 100.0f`;
        t.humidity ??= `${n}_r.humidity_mpct / 1000.0f`;
        t.pressure ??= `${n}_r.pressure_pa / 100.0f`;
        break;
      case "bmi270":
        out.includes.push(`#include "bmi270.h"`);
        out.globals.push(`static bmi270_t ${n};`, `static bool ${n}_ok;`, `static bmi270_reading_t ${n}_r;`);
        out.init.push(
          `    /* BMI270: bmi270_init lo reinicia, espera los 2 ms del reinicio (antes no responde: NACK),`,
          `     * sube el archivo de configuración y espera INTERNAL_STATUS = init_ok. */`,
          `    const bmi270_settings_t ${n}_cfg = {.odr_hz = 100, .acc_range_g = 4, .gyr_range_dps = 500};`,
          `    ${n}_ok = bmi270_init(&${n}, bus, ${ADDR(p)}, &${n}_cfg) == SENSOR_OK;`,
          `    say("${n}: %s\\n", ${n}_ok ? "listo" : "no responde (revisa SDA, SCL y la dirección)");`,
        );
        out.read.push(
          `    /* SENSOR_ERR_NOT_READY no es un error: todavía no hay una muestra nueva. */`,
          `    if (${n}_ok && bmi270_read(&${n}, &${n}_r) == SENSOR_OK) {`,
          `        say("${n}: acc %ld %ld %ld mg\\n", (long)${n}_r.acc_mg[0], (long)${n}_r.acc_mg[1], (long)${n}_r.acc_mg[2]);`,
          `    }`,
        );
        t.acc ??= `${n}_r.acc_mg`;
        break;
      case "bmm350":
        out.includes.push(`#include "bmm350.h"`);
        out.globals.push(`static bmm350_t ${n};`, `static bool ${n}_ok;`);
        out.init.push(
          `    /* BMM350: 100 Hz con promedio de 4; bmm350_init lee la OTP para corregir cada eje. */`,
          `    ${n}_ok = bmm350_init(&${n}, bus, ${ADDR(p)}, 100000, 2) == SENSOR_OK;`,
          `    say("${n}: %s\\n", ${n}_ok ? "listo" : "no responde (revisa SDA, SCL y la dirección)");`,
        );
        out.read.push(
          `    bmm350_reading_t ${n}_r;`,
          `    if (${n}_ok && bmm350_read(&${n}, &${n}_r) == SENSOR_OK) {`,
          `        say("${n}: %ld %ld %ld uT\\n", (long)${n}_r.mag_ut[0], (long)${n}_r.mag_ut[1], (long)${n}_r.mag_ut[2]);`,
          `    }`,
        );
        break;
      case "fxl6408":
        out.includes.push(`#include "fxl6408.h"`);
        out.globals.push(`static fxl6408_t ${n};`, `static bool ${n}_ok;`);
        out.init.push(
          `    /* FXL6408: expansor de 8 pines; IO0 como salida. */`,
          `    ${n}_ok = fxl6408_init(&${n}, bus, ${ADDR(p)}) == SENSOR_OK && fxl6408_output(&${n}, 0, 1) == SENSOR_OK;`,
          `    say("${n}: %s\\n", ${n}_ok ? "listo" : "no responde (revisa SDA, SCL y la dirección)");`,
        );
        out.read.push(`    if (${n}_ok) fxl6408_set(&${n}, 0, (uint8_t)(seq & 1));  /* IO0 cambia en cada vuelta */`);
        break;
      default: {
        const id = ID_REGISTER[p.module];
        if (!id) {
          out.init.push(`    /* ${p.title} (${n}): sin driver en la biblioteca de bloques; su dirección es ${ADDR(p)}. */`);
          break;
        }
        out.init.push(
          `    /* ${p.title}: sin driver en la biblioteca; se lee su registro de identidad (${hex(id.reg)}),`,
          `     * que debe valer ${hex(id.value)}. Prueba el cableado y la dirección. */`,
          `    {`,
          `        uint8_t who = 0;`,
          `        int err = sensor_bus_read_u8(bus, ${ADDR(p)}, ${hex(id.reg)}, &who);`,
          `        say("${n}: id %s0x%02X (se espera ${hex(id.value)})\\n", err == SENSOR_OK ? "" : "sin respuesta, ", (unsigned)who);`,
          `    }`,
        );
      }
    }
  }
  return out;
}
