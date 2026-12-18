import { pythonParts } from "./part-code";
import { type BoardPlan, hex, ID_REGISTER, PY_DRIVERS, upper } from "./plan";
import type { GeneratedBoard, Sources } from "./types";

// Etapa 20.4: a Python program for a Raspberry Pi: gpiozero for the pins, smbus2 for I²C (the
// library's Python drivers when there is one), and the MQTT gateway with the blocks
// mqtt-telemetry-sub, telemetry-codec and telemetry-store. requirements.txt pins exact versions.
// The same program runs in FirmLab's Pi emulator (Pyodide), whose gpiozero, smbus2 and paho talk
// to the simulation instead of the hardware.

/** The versions the blocks were tested with (packs/blocks/*). */
export const PY_REQUIREMENTS = { gpiozero: "2.0.1", smbus2: "0.5.1", "paho-mqtt": "2.1.0" } as const;

export function python(plan: BoardPlan, project: string, src: Sources): GeneratedBoard {
  const notes: string[] = [];
  const outs = plan.parts.filter((p) => p.role === "out");
  const ins = plan.parts.filter((p) => p.role === "in");
  const pwms = plan.parts.filter((p) => p.role === "pwm");
  const i2c = plan.parts.filter((p) => p.role === "i2c");
  // Etapa 23.4: the parts with code of their own (servo, motor, HC-SR04, keypad…).
  const own = pythonParts(plan.parts.filter((p) => p.role === "part"));
  notes.push(...own.notes);
  for (const p of plan.parts.filter((x) => x.role === "adc")) notes.push(`${p.title} (${p.name}): la Pi no tiene ADC; conéctalo por un MCP3008 en SPI0 (gpiozero.MCP3008), como en RPI-22.`);
  for (const p of plan.parts.filter((x) => x.role === "other")) notes.push(`${p.title} (${p.name}): el generador todavía no escribe su código; sus pines están al principio de main.py.`);
  for (const l of plan.otherLinks) notes.push(`El enlace ${l.protocol.toUpperCase()} ${l.id}: el generador escribe MQTT; para ${l.protocol.toUpperCase()} usa el bloque de la biblioteca a mano.`);
  const gateway = plan.subscribe.length > 0;
  const store = gateway && plan.nodes.some((n) => n.blocks.includes("telemetry-store"));
  const drivers = [...new Set(i2c.map((p) => PY_DRIVERS[p.module]).filter((x): x is string => !!x))];

  const py: string[] = [
    `"""${plan.board.display.short}: proyecto «${project}». Generado por FirmLab a partir del proyecto.`,
    "",
    "Los pines salen del cableado del proyecto (números BCM, los de gpiozero). Si cambias un cable en",
    "FirmLab, vuelve a generar y este archivo cambia; lo que escribiste tú en el proyecto no se toca.",
    "",
    "    python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt",
    "    python3 main.py",
    '"""',
    "import time",
    "",
  ];
  const gz = [...new Set([...(outs.length ? ["LED", "OutputDevice"] : []), ...(ins.length ? ["Button"] : []), ...(pwms.length ? ["PWMOutputDevice"] : []), ...own.imports])];
  if (gz.length) py.push(`from gpiozero import ${gz.join(", ")}`);
  if (own.imports.includes("TonalBuzzer")) py.push("from gpiozero.tones import Tone");
  if (i2c.length) py.push("from smbus2 import SMBus");
  if (drivers.includes("bme688-smbus")) py.push("from bme688_smbus import BME688");
  if (gateway) py.push("from telemetry_subscriber import connect", ...(store ? ["from telemetry_store import TelemetryStore"] : []));
  py.push("", `# Cada vuelta del lazo, en segundos.`, `PERIOD_S = ${(plan.periodMs / 1000).toFixed(3).replace(/\.?0+$/, "")}`, "# Cuántas vueltas: None, para siempre (Ctrl+C para salir).", "VUELTAS = None", "");
  for (const p of plan.parts) {
    const rows = Object.entries(p.pins).filter(([s]) => !(p.role === "i2c" && /^(SDA|SCL)$/i.test(s)));
    for (const [s, ref] of rows) {
      if (ref.gpio === undefined) notes.push(`${p.name}.${s}: el pin ${ref.id} no es un GPIO.`);
      py.push(`${upper(p.name)}_${upper(s)} = ${ref.gpio ?? "None"}  # ${p.title}: GPIO${ref.gpio ?? "?"} (pin ${ref.label.split(" ")[0]})`);
    }
    if (p.address !== undefined) py.push(`${upper(p.name)}_ADDR = ${hex(p.address)}  # ${p.title}: dirección I2C`);
  }
  if (plan.i2c) py.push("# I2C: bus 1, en los pines 3 (SDA, GPIO2) y 5 (SCL, GPIO3). La Pi ya trae pull-ups de 1,8 kΩ.");
  if (gateway) py.push(`BROKER = "localhost"  # el broker Mosquitto (bloque mosquitto-broker) corre en esta misma Pi`);
  py.push("", "");
  for (const lines of own.helpers.values()) py.push(...lines);
  py.push("def main():", `    print("${plan.board.display.short}: proyecto «${project}» (FirmLab)")`);
  py.push(...own.setup);
  for (const p of outs) {
    const s = Object.keys(p.pins)[0] ?? "";
    py.push(`    ${p.name} = ${p.module === "led" ? "LED" : "OutputDevice"}(${upper(p.name)}_${upper(s)})  # ${p.title}`);
  }
  for (const p of ins) py.push(`    ${p.name} = Button(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")})  # ${p.title}: pull-up interno, a GND`);
  for (const p of pwms) for (const s of Object.keys(p.pins)) py.push(`    ${p.name}_${s.toLowerCase()} = PWMOutputDevice(${upper(p.name)}_${upper(s)})  # ${p.title}: 100 Hz por software`);
  if (i2c.length) py.push("    bus = SMBus(1)");
  for (const p of i2c) {
    if (p.module === "bme688") {
      py.push(
        "    # BME688 (bloque bme688-smbus): el mismo driver que en C, con las mismas cuentas enteras.",
        "    # Al crearlo lee el chip_id, lo reinicia y espera; read() espera new_data antes de leer.",
        `    ${p.name} = BME688(bus, ${upper(p.name)}_ADDR)`,
      );
      continue;
    }
    const id = ID_REGISTER[p.module];
    if (id) {
      py.push(
        `    # ${p.title}: sin driver en Python en la biblioteca; se lee su registro de identidad,`,
        `    # que debe valer ${hex(id.value)}. Un OSError 121 es un NACK: nadie contesta en esa dirección.`,
        "    try:",
        `        print("${p.name}: id", hex(bus.read_byte_data(${upper(p.name)}_ADDR, ${hex(id.reg)})), "(se espera ${hex(id.value)})")`,
        "    except OSError as e:",
        `        print("${p.name}: sin respuesta", e)`,
      );
    }
  }
  if (gateway) {
    const filters = plan.subscribe.map((s) => `${s.filter} (de ${s.from.join(", ")})`).join("; ");
    py.push(
      `    # La pasarela: se suscribe a la telemetría de los nodos (${filters}), la decodifica`,
      "    # (protobuf o JSON, bloque telemetry-codec) y cuenta las pérdidas por número de secuencia.",
      ...(store ? ["    store = TelemetryStore(\"telemetria.db\")  # SQLite, bloque telemetry-store"] : []),
      "",
      "    def show(node, values):",
      `        print(node, values.get("seq"), values.get("temperature_c"))`,
      "",
      `    sub = connect(BROKER, on_telemetry=show${store ? ", store=store" : ""})`,
    );
  }
  py.push("", "    seq = 0", "    while VUELTAS is None or seq < VUELTAS:");
  for (const p of outs) py.push(`        ${p.name}.value = seq % 2  # cambia en cada vuelta`);
  for (const p of ins) py.push(`        print("${p.name}:", "apretado" if ${p.name}.is_pressed else "suelto")`);
  for (const p of pwms) for (const s of Object.keys(p.pins)) py.push(`        ${p.name}_${s.toLowerCase()}.value = (seq * 0.1) % 1.0`);
  py.push(...own.loop);
  for (const p of i2c.filter((x) => x.module === "bme688")) {
    py.push(`        r = ${p.name}.read()`, `        print("${p.name}: %.2f C  %.2f hPa  %.1f %%HR" % (r["temperature_c"], r["pressure_hpa"], r["humidity_pct"]))`);
  }
  if (gateway && store) py.push("        if seq % 10 == 9:", "            print(\"pérdidas:\", store.losses())");
  py.push("        seq += 1", "        time.sleep(PERIOD_S)", ...(gateway ? ["    sub.client.loop_stop()"] : []), "", "", 'if __name__ == "__main__":', "    main()", "");

  const req = [
    "# Versiones exactas, las mismas con que se probaron los bloques.",
    ...(gz.length ? [`gpiozero==${PY_REQUIREMENTS.gpiozero}`] : []),
    ...(i2c.length ? [`smbus2==${PY_REQUIREMENTS.smbus2}`] : []),
    ...(gateway ? [`paho-mqtt==${PY_REQUIREMENTS["paho-mqtt"]}`] : []),
    "",
  ];
  const files: Record<string, string> = { "main.py": py.join("\n"), "requirements.txt": req.join("\n") };
  const blocks = [...drivers, ...(gateway ? ["telemetry-codec", "mqtt-telemetry-sub", ...(store ? ["telemetry-store"] : [])] : [])];
  for (const id of blocks) {
    const all = src.blockFiles(id) ?? {};
    for (const f of src.blockMeta(id)?.files ?? []) {
      const text = all[f];
      if (text === undefined) notes.push(`Falta ${f} del bloque ${id}.`);
      else files[f.split("/").pop() ?? f] = text;
    }
  }
  if (gateway) {
    const broker = src.blockFiles("mosquitto-broker") ?? {};
    for (const f of ["mosquitto.conf", "compose.yaml"]) if (broker[f]) files[`broker/${f}`] = broker[f];
  }
  return { board: plan.board.id, family: "python", dir: plan.board.id, main: "main.py", files, blocks, notes };
}
