import { cSensors } from "./c-sensors";
import { arduinoParts } from "./part-code";
import { type BoardPlan, hex, type PinRef, upper } from "./plan";
import type { GeneratedBoard, Sources } from "./types";

// Etapa 20.4: an Arduino sketch for the Uno. The I²C sensors use the same C drivers as the ESP32-S3
// (packs/blocks), copied next to the sketch, over a sensor_bus_t made with Wire: the Arduino IDE
// compiles every .c and .cpp of the sketch folder. Libraries: only Wire, which comes with the core.
//
// Etapa 22: the same writer for the other Arduino cores, when a project picks them: Arduino-ESP32
// on the ESP32-S3 (pins are GPIO numbers) and STM32duino on the NUCLEO (pins are PA5…). Those
// projects also carry a platformio.ini with the toolchain of packs/firmware/esp32-arduino and
// packs/firmware/nucleo-g474re-arduino (src_dir = the sketch folder). The Uno's sketch is unchanged.

const PWM_PINS = new Set(["3", "5", "6", "9", "10", "11"]);

type Core = "avr" | "esp32" | "stm32";
const coreOf = (plan: BoardPlan): Core => (plan.board.mcu === "esp32s3" ? "esp32" : plan.board.mcu === "stm32g474" ? "stm32" : "avr");

/** The pin as the core names it: "13"/"A0" on the Uno, 8 on the ESP32-S3, PA5 on the NUCLEO. */
function pinName(core: Core, ref: PinRef): string | undefined {
  if (core === "esp32") return ref.gpio === undefined ? undefined : String(ref.gpio);
  if (core === "stm32") return ref.port === undefined ? undefined : `P${ref.port}${ref.bit ?? 0}`;
  return ref.arduino;
}

/** The PlatformIO project of a generated sketch on the ESP32-S3 or the NUCLEO (Etapa 22). */
export function sketchPlatformio(core: Core, sketch: string, imv2: boolean): string | undefined {
  if (core === "esp32") {
    const env = imv2 ? "im_v2" : "devkitc1";
    return [
      "; Generado por FirmLab: Arduino-ESP32 3.3.12 (pioarduino 55.03.312), como packs/firmware/esp32-arduino.",
      "[platformio]",
      `src_dir = ${sketch}`,
      `default_envs = ${env}`,
      "",
      `[env:${env}]`,
      "platform = https://github.com/pioarduino/platform-espressif32/releases/download/55.03.312-1/platform-espressif32.zip",
      "framework = arduino",
      ...(imv2
        ? ["board = esp32-s3-devkitc-1-n32r8v", "board_build.flash_size = 16MB", "board_upload.flash_size = 16MB", "board_build.partitions = default_16MB.csv"]
        : ["board = esp32-s3-devkitc1-n16r8"]),
      "monitor_speed = 115200",
      "build_flags =",
      "    -DCORE_DEBUG_LEVEL=1",
      ...(imv2 ? ["    -DARDUINO_USB_CDC_ON_BOOT=1"] : []),
      "",
    ].join("\n");
  }
  if (core === "stm32")
    return [
      "; Generado por FirmLab: STM32duino (framework-arduinoststm32 4.21200.0), como packs/firmware/nucleo-g474re-arduino.",
      "[platformio]",
      `src_dir = ${sketch}`,
      "",
      "[env:nucleo_g474re]",
      "platform = ststm32@19.6.0",
      "board = nucleo_g474re",
      "framework = arduino",
      "monitor_speed = 115200",
      "; Serial en USART2 (PA2/PA3), el puerto del ST-LINK, como la HAL y como Renode.",
      "build_flags =",
      "    -DSERIAL_UART_INSTANCE=2",
      "    -DPIN_SERIAL_TX=PA_2_ALT1",
      "    -DPIN_SERIAL_RX=PA_3_ALT1",
      "",
    ].join("\n");
  return undefined;
}

export function arduino(plan: BoardPlan, project: string, src: Sources): GeneratedBoard {
  const notes: string[] = [];
  const core = coreOf(plan);
  const sketch = (project.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "proyecto").slice(0, 40);
  const sensors = cSensors(plan.parts);
  const outs = plan.parts.filter((p) => p.role === "out");
  const ins = plan.parts.filter((p) => p.role === "in");
  const adcs = plan.parts.filter((p) => p.role === "adc");
  const pwms = plan.parts.filter((p) => p.role === "pwm").flatMap((p) => Object.entries(p.pins).map(([s, ref]) => ({ p, s, ref })));
  // Etapa 23.4: the parts with code of their own (servo, motor, strip, HC-SR04, keypad…).
  const own = arduinoParts(plan.parts.filter((p) => p.role === "part"), core);
  notes.push(...own.notes);
  if (plan.publish.length || plan.subscribe.length || plan.otherLinks.length)
    notes.push(
      core === "esp32"
        ? "La variante Arduino-ESP32 todavía no escribe la red (Wi-Fi, MQTT): para los enlaces del proyecto, genera con ESP-IDF o mira ESPA-05."
        : core === "stm32"
          ? "La NUCLEO no tiene radio: los enlaces de red del proyecto quedan fuera de su sketch."
          : "El Uno no tiene radio: los enlaces de red del proyecto quedan fuera de su sketch.",
    );
  for (const p of plan.parts.filter((x) => x.role === "other")) notes.push(`${p.title} (${p.name}): el generador todavía no escribe su código; sus pines están al principio del sketch.`);
  for (const { p, s, ref } of pwms) if (core === "avr" && ref.arduino && !PWM_PINS.has(ref.arduino)) notes.push(`${p.name}.${s}: el pin ${ref.label} no tiene PWM en el Uno (sí 3, 5, 6, 9, 10 y 11).`);

  const def = (name: string, value: string, comment: string) => `#define ${name} ${value}   // ${comment}`;
  const c: string[] = [
    `// ${plan.board.display.short}: proyecto «${project}». Generado por FirmLab a partir del proyecto: los`,
    "// pines salen del cableado. Si cambias un cable en FirmLab, vuelve a generar y este sketch cambia;",
    "// lo que escribiste tú en el proyecto no se toca.",
    "//",
    `// Librerías: Wire (viene con el núcleo ${core === "esp32" ? "Arduino-ESP32" : core === "stm32" ? "STM32duino" : "Arduino AVR"}). Los drivers de los sensores son los de la`,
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
      const name = pinName(core, ref);
      if (name === undefined) notes.push(`${p.name}.${s}: el pin ${ref.id} no tiene nombre de Arduino.`);
      c.push(def(`${upper(p.name)}_${upper(s)}`, name ?? "-1", `${p.title}: ${ref.label}`));
    }
    if (p.address !== undefined) c.push(def(`${upper(p.name)}_ADDR`, hex(p.address), `${p.title}: dirección I2C`));
  }
  // Etapa 22: on the ESP32-S3 and the NUCLEO the I²C pins are chosen in code, not fixed by the core.
  const i2cPins = plan.parts.find((p) => p.role === "i2c")?.pins;
  const sda = i2cPins?.["SDA"] ? pinName(core, i2cPins["SDA"]) : undefined;
  const scl = i2cPins?.["SCL"] ? pinName(core, i2cPins["SCL"]) : undefined;
  if (core !== "avr" && plan.i2c && sda && scl) c.push(def("I2C_SDA", sda, "SDA del bus de los sensores"), def("I2C_SCL", scl, "SCL del bus de los sensores"));
  c.push(
    "",
    ...(core === "avr"
      ? ["// Todo lo que el sketch imprime pasa por aquí, a 115200 baudios. Solo enteros: el printf del AVR no", "// tiene %f."]
      : ["// Todo lo que el sketch imprime pasa por aquí, a 115200 baudios."]),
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
      ...(core === "avr"
        ? ["// El bus I2C de los drivers, hecho con Wire. SDA = A4 y SCL = A5 en el Uno; los módulos suelen traer", "// sus pull-ups. Cuidado: el Uno es de 5 V y muchos sensores son de 3,3 V."]
        : ["// El bus I2C de los drivers, hecho con Wire, en I2C_SDA e I2C_SCL. La placa es de 3,3 V: un módulo con", "// pull-ups a 5 V necesita un conversor de nivel."]),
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
      ...(core === "avr"
        ? ["  delay(ms);"]
        : ["  delay(ms + 1);  // al menos lo pedido: delay() cuenta en ticks de 1 ms y el primero puede llegar enseguida"]),
      "}",
      "",
      ...(core === "esp32"
        ? ["// La Wire de Arduino-ESP32 guarda 128 bytes: el registro y 127 de datos.", "static const sensor_bus_t i2c_bus = {wire_read, wire_write, wire_delay, nullptr, 127};"]
        : [`// La Wire ${core === "stm32" ? "de STM32duino" : "del Uno"} guarda 32 bytes: el registro y 31 de datos.`, "static const sensor_bus_t i2c_bus = {wire_read, wire_write, wire_delay, nullptr, 31};"]),
      ...sensors.globals,
      "static uint32_t seq;",
      "",
    );
  } else c.push("static uint32_t seq;", "");
  if (own.globals.length) c.push(...own.globals, "");
  for (const lines of own.helpers.values()) c.push(...lines);
  c.push("void setup() {", "  Serial.begin(115200);", `  say("\\r\\n${plan.board.display.short}: proyecto %s (FirmLab)\\r\\n", "${sketch}");`);
  for (const p of outs) c.push(`  pinMode(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}, OUTPUT);   // ${p.title}`);
  for (const p of ins) c.push(`  pinMode(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}, INPUT_PULLUP);   // ${p.title}: a GND, apretado lee LOW`);
  for (const { p, s } of pwms) c.push(`  pinMode(${upper(p.name)}_${upper(s)}, OUTPUT);   // ${p.title}: PWM con analogWrite`);
  const wireBegin =
    core === "esp32" && sda && scl
      ? ["  Wire.begin(I2C_SDA, I2C_SCL, 100000);"]
      : core === "stm32" && sda && scl
        ? ["  Wire.setSDA(I2C_SDA);", "  Wire.setSCL(I2C_SCL);", "  Wire.begin();"]
        : ["  Wire.begin();"];
  c.push(...own.setup);
  if (plan.i2c) c.push(...wireBegin, "  const sensor_bus_t *bus = &i2c_bus;", "  (void)bus;", ...sensors.init.map((l) => l.replace(/^ {4}/, "  ")));
  c.push("}", "", "void loop() {");
  for (const p of outs) c.push(`  digitalWrite(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}, (seq & 1) ? HIGH : LOW);   // cambia en cada vuelta`);
  for (const p of ins) c.push(`  say("${p.name}: %s\\r\\n", digitalRead(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}) == LOW ? "apretado" : "suelto");`);
  for (const p of adcs) c.push(`  say("${p.name}: %d de ${core === "esp32" ? 4095 : 1023}\\r\\n", analogRead(${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")}));`);
  pwms.forEach(({ p, s }, i) => c.push(`  analogWrite(${upper(p.name)}_${upper(s)}, (int)((seq * ${16 + i * 8}u) % 256u));`));
  c.push(...own.loop);
  if (plan.i2c) c.push(...sensors.read.map((l) => l.replace(/^ {4}/, "  ").replace(/\\n"/g, '\\r\\n"')));
  c.push("  seq++;", "  delay(PERIOD_MS);", "}", "");

  const files: Record<string, string> = { [`${sketch}/${sketch}.ino`]: c.join("\n") };
  const pio = sketchPlatformio(core, sketch, plan.board.id === "im-v2");
  if (pio) files["platformio.ini"] = pio;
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
