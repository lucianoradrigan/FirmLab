// Sesión con la placa, H.2: un lab de sensores de la ESP32 en FirmLab (SEN-01…05), corrido con el
// mismo motor que la página (sim-core: el .wasm de referencia del lab contra los modelos de
// registros, con el bus en modo de tiempos «real»), y su consola y registro I²C a archivos.
//
// Es lo que hace el worker de la página (packages/sim-core/src/wasm/worker.ts): el mismo bus, la
// misma placa de sensores (WASM_SENSOR_BOARD) y el mismo runWasm; sin la página, sin JSPI (las
// esperas solo mueven el reloj simulado, como en la página cuando corre «a toda velocidad»).
//
// Uso (contenedor node:24.14.0-slim; el banco en /banco y FirmLab en /firmlab, solo lectura):
//   node /banco/herramientas/firmlab_registro.mjs <lab> <salida> [--sin-esperas] [--ms <ms simulados>] [--modo real|ideal]
// Escribe <salida>/consola.txt y <salida>/registro.jsonl (una transacción de FirmLab por línea:
// {at_us, address, op, reg, ack, bytes}, tal cual las da I2cBus.onTransaction).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const firmlab = process.env.FIRMLAB ?? "/firmlab";
const src = `${firmlab}/packages/sim-core/src`;
const { I2cBus } = await import(`${src}/sensors/i2c.ts`);
const { i2cModel } = await import(`${src}/sensors/catalog.ts`);
const { SimClock, timingContext } = await import(`${src}/sensors/timing.ts`);
const { runWasm } = await import(`${src}/wasm/program.ts`);
const { WASM_SENSOR_BOARD } = await import(`${src}/wasm/worker.ts`);

// apps/web/src/domain/emulator/wasm-labs.ts
const LABS = { "SEN-01": "firmlab-i2c", "SEN-02": "bme688", "SEN-03": "bmi270", "SEN-04": "bmm350", "SEN-05": "fxl6408" };

const args = process.argv.slice(2);
const [lab, salida] = args;
const flag = (name) => args.includes(name);
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
if (!LABS[lab] || !salida) {
  console.error("uso: firmlab_registro.mjs <SEN-01…05> <salida> [--sin-esperas] [--ms N] [--modo real|ideal]");
  process.exit(2);
}
const bloque = LABS[lab];
const nombre = flag("--sin-esperas") ? `${bloque}-no-wait` : bloque;
const wasm = readFileSync(`${firmlab}/packages/sim-core/fixtures/wasm/${nombre}.wasm`);
const modo = opt("--modo", "real");
const limitMs = Number(opt("--ms", "10000"));

const clock = new SimClock();
const bus = new I2cBus({ timing: timingContext({ mode: modo, clock }) });
for (const s of WASM_SENSOR_BOARD) bus.attach(i2cModel(s.model, s.address));
const registro = [];
bus.onTransaction((t) => registro.push({ at_us: t.atUs, address: t.address, op: t.op, reg: t.reg, ack: t.ack, bytes: [...t.bytes] }));
let consola = "";
const fin = await runWasm(wasm, bus, { output: (t) => (consola += t) }, { limitMs, suspend: false });

mkdirSync(salida, { recursive: true });
writeFileSync(`${salida}/consola.txt`, consola);
writeFileSync(`${salida}/registro.jsonl`, registro.map((r) => JSON.stringify(r)).join("\n") + "\n");
writeFileSync(`${salida}/corrida.json`, JSON.stringify({ lab, wasm: `${nombre}.wasm`, modo, limitMs, fin, transacciones: registro.length }, null, 1) + "\n");
console.log(`${lab} ${nombre}.wasm (${modo}): ${registro.length} transacciones, fin ${JSON.stringify(fin)}`);
