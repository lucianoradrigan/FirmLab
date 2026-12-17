import { cSensors } from "./c-sensors";
import { type BoardPlan, hex, upper } from "./plan";
import type { GeneratedBoard, Sources } from "./types";

// Etapa 20.4: an Arduino sketch for the Uno. The I²C sensors use the same C drivers as the ESP32-S3
// (packs/blocks), copied next to the sketch, over a sensor_bus_t made with Wire: the Arduino IDE
// compiles every .c and .cpp of the sketch folder. Libraries: only Wire, which comes with the core.

const PWM_PINS = new Set(["3", "5", "6", "9", "10", "11"]);

export function arduino(plan: BoardPlan, project: string, src: Sources): GeneratedBoard {
  const notes: string[] = [];
  const sketch = (project.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "proyecto").slice(0, 40);
  const sensors = cSensors(plan.parts);
  const outs = plan.parts.filter((p) => p.role === "out");
  const ins = plan.parts.filter((p) => p.role === "in");
  const adcs = plan.parts.filter((p) => p.role === "adc");
  const pwms = plan.parts.filter((p) => p.role === "pwm").flatMap((p) => Object.entries(p.pins).map(([s, ref]) => ({ p, s, ref })));
  if (plan.publish.length || plan.subscribe.length || plan.otherLinks.length) notes.push("El Uno no tiene radio: los enlaces de red del proyecto quedan fuera de su sketch.");
  for (const p of plan.parts.filter((x) => x.role === "other")) notes.push(`${p.title} (${p.name}): el generador todavía no escribe su código; sus pines están al principio del sketch.`);
  for (const { p, s, ref } of pwms) if (ref.arduino && !PWM_PINS.has(ref.arduino)) notes.push(`${p.name}.${s}: el pin ${ref.label} no tiene PWM en el Uno (sí 3, 5, 6, 9, 10 y 11).`);

  const def = (name: string, value: string, comment: string) => `#define ${name} ${value}   // ${comment}`;
  const c: string[] = [
    `// ${plan.board.display.short}: proyecto «${project}». Generado por FirmLab a partir del proyecto: los`,
    "// pines salen del cableado. Si cambias un cable en FirmLab, vuelve a generar y este sketch cambia;",
    "// lo que escribiste tú en el proyecto no se toca.",
    "//",
    "// Librerías: Wire (viene con el núcleo Arduino AVR). Los drivers de los sensores son los de la",
    "// biblioteca de bloques de FirmLab, en esta misma carpeta.",
    "#include <Arduino.h>",
    "#include <stdarg.h>",
    ...(plan.i2c ? ["#include <Wire.h>", `#include "sensor_bus.h"`] : []),
    ...sensors.includes,
    "",
    `// Cada vuelta del lazo: ${plan.periodMs} ms.`,
    `#define PERIOD_MS ${plan.periodMs}`,
  ];
  for (const p of plan.parts) {
    const rows = Object.entries(p.pins).filter(([s]) => !(p.role === "i2c" && /^(SDA|SCL)$/i.test(s)));
    for (const [s, ref] of rows) {
      if (ref.arduino === undefined) notes.push(`${p.name}.${s}: el pin ${ref.id} no tiene nombre de Arduino.`);
      c.push(def(`${upper(p.name)}_${upper(s)}`, ref.arduino ?? "-1", `${p.title}: ${ref.label}`));
    }
    if (p.address !== undefined) c.push(def(`${upper(p.name)}_ADDR`, hex(p.address), `${p.title}: dirección I2C`));
  }
  c.push(
    "",
    "// Todo lo que el sketch imprime pasa por aquí, a 115200 baudios. Solo enteros: el printf del AVR no",
    "// tiene %f.",
    "static void say(const char *fmt, ...) {",
    "  char buf[96];",
    "  va_list ap;",
    "  va_start(ap, fmt);",
    "  vsnprintf(buf, sizeof buf, fmt, ap);",
    "  va_end(ap);",
    "  Serial.print(buf);",
    "}",
    "",
  );
  if (plan.i2c) {
    c.push(
      "// El bus I2C de los drivers, hecho con Wire. SDA = A4 y SCL = A5 en el Uno; los módulos suelen traer",
      "// sus pull-ups. Cuidado: el Uno es de 5 V y muchos sensores son de 3,3 V.",
      "static int wire_read(void *ctx, uint8_t addr, uint8_t reg, uint8_t *data, size_t len) {",
      "  (void)ctx;",
      "  Wire.beginTransmission(addr);",
      "  Wire.write(reg);",
      "  if (Wire.endTransmission(false) != 0) return SENSOR_ERR_BUS;  // sin ACK: nadie en esa dirección",
      "  if (Wire.requestFrom(addr, (uint8_t)len) != len) return SENSOR_ERR_BUS;",
      "  for (size_t i = 0; i < len; i++) data[i] = Wire.read();",
      "  return SENSOR_OK;",
      "}",
      "",
      "static int wire_write(void *ctx, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len) {",
      "  (void)ctx;",
      "  Wire.beginTransmission(addr);",
      "  Wire.write(reg);",
      "  Wire.write(data, len);",
      "  return Wire.endTransmission() == 0 ? SENSOR_OK : SENSOR_ERR_BUS;",
      "}",
      "",
      "static void wire_delay(void *ctx, uint32_t ms) {",
      "  (void)ctx;",
      "  delay(ms);",
      "}",
      "",
      "// La Wire del Uno guarda 32 bytes: el registro y 31 de datos.",
      "static const sensor_bus_t i2c_bus = {wire_read, wire_write, wire_delay, nullptr, 31};",
      ...sensors.globals,
      "static uint32_t seq;",
      "",
    );
  } else c.push("static uint32_t seq;", "");
  c.push("void setup() {", "  Serial.begin(115200);", `  say("\\r\\n${plan.board.display.short}: proyecto %s (FirmLab)\\r\\n", "${sketch}");`);
  for (const p of outs) c.push(`  pinMode(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}, OUTPUT);   // ${p.title}`);
  for (const p of ins) c.push(`  pinMode(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}, INPUT_PULLUP);   // ${p.title}: a GND, apretado lee LOW`);
  for (const { p, s } of pwms) c.push(`  pinMode(${upper(p.name)}_${upper(s)}, OUTPUT);   // ${p.title}: PWM con analogWrite`);
  if (plan.i2c) c.push("  Wire.begin();", "  const sensor_bus_t *bus = &i2c_bus;", "  (void)bus;", ...sensors.init.map((l) => l.replace(/^ {4}/, "  ")));
  c.push("}", "", "void loop() {");
  for (const p of outs) c.push(`  digitalWrite(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}, (seq & 1) ? HIGH : LOW);   // cambia en cada vuelta`);
  for (const p of ins) c.push(`  say("${p.name}: %s\\r\\n", digitalRead(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}) == LOW ? "apretado" : "suelto");`);
  for (const p of adcs) c.push(`  say("${p.name}: %d de 1023\\r\\n", analogRead(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}));`);
  pwms.forEach(({ p, s }, i) => c.push(`  analogWrite(${upper(p.name)}_${upper(s)}, (int)((seq * ${16 + i * 8}u) % 256u));`));
  if (plan.i2c) c.push(...sensors.read.map((l) => l.replace(/^ {4}/, "  ").replace(/\\n"/g, '\\r\\n"')));
  c.push("  seq++;", "  delay(PERIOD_MS);", "}", "");

  const files: Record<string, string> = { [`${sketch}/${sketch}.ino`]: c.join("\n") };
  const blocks: string[] = [];
  if (plan.i2c) {
    const sensorBus = src.blockFiles("firmlab-i2c")?.["include/sensor_bus.h"];
    if (sensorBus) files[`${sketch}/sensor_bus.h`] = sensorBus;
    for (const id of sensors.blocks) {
      blocks.push(id);
      const meta = src.blockMeta(id);
      const all = src.blockFiles(id) ?? {};
      for (const f of meta?.files ?? []) {
        if (f.endsWith("CMakeLists.txt")) continue;
        const text = all[f];
        if (text === undefined) notes.push(`Falta ${f} del bloque ${id}.`);
        else files[`${sketch}/${f.split("/").pop() ?? f}`] = text;
      }
    }
  }
  return { board: plan.board.id, family: "arduino", dir: plan.board.id, main: `${sketch}/${sketch}.ino`, files, blocks, notes };
}
