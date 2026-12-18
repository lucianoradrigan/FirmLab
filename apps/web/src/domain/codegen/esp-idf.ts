import { cSensors } from "./c-sensors";
import { espIdfParts } from "./part-code";
import { type BoardPlan, hex, quote, upper } from "./plan";
import type { GeneratedBoard, Sources } from "./types";

// Etapa 20.4: an ESP-IDF 5.5 project for an ESP32-S3 board (DevKitC-1, IM-V2): CMakeLists.txt,
// main/ with app_main.c, board_pins.h (from the wiring) and net_config.h, the library's blocks as
// components/, sdkconfig.defaults and idf_component.yml. Nothing is downloaded at build time: the
// blocks are copied, and ESP-IDF's own components cover the rest.

const header = (plan: BoardPlan, project: string) =>
  [
    `/* ${plan.board.display.short} — proyecto «${project}». Generado por FirmLab a partir del proyecto:`,
    ` * los pines salen del cableado (board_pins.h). Si cambias un cable en FirmLab, vuelve a generar y`,
    ` * este archivo cambia; lo que escribiste tú en el proyecto no se toca. */`,
  ].join("\n");

/** A block and the blocks it needs, dependencies first. */
export function withDeps(ids: readonly string[], src: Sources): string[] {
  const out: string[] = [];
  const visit = (id: string) => {
    if (out.includes(id)) return;
    for (const dep of src.blockMeta(id)?.blocks ?? []) visit(dep);
    out.push(id);
  };
  ids.forEach(visit);
  return out;
}

export function espIdf(plan: BoardPlan, project: string, src: Sources): GeneratedBoard {
  const notes: string[] = [];
  const name = project.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "proyecto";
  const sensors = cSensors(plan.parts);
  const outs = plan.parts.filter((p) => p.role === "out");
  const ins = plan.parts.filter((p) => p.role === "in");
  const adcs = plan.parts.filter((p) => p.role === "adc");
  const pwms = plan.parts.filter((p) => p.role === "pwm");
  // Etapa 23.4: the parts with code of their own (servo, motor, HC-SR04, keypad…).
  const own = espIdfParts(plan.parts.filter((p) => p.role === "part"));
  notes.push(...own.notes);
  const net = plan.publish.length > 0;
  const proto = plan.publish.some((m) => m.format === "protobuf");
  const first = plan.publish[0];
  const node = first?.node ?? plan.nodes[0]?.name ?? "nodo-1";
  for (const p of plan.parts.filter((x) => x.role === "other")) notes.push(`${p.title} (${p.name}): el generador todavía no escribe su código; sus pines están en board_pins.h.`);
  for (const l of plan.otherLinks) notes.push(`El enlace ${l.protocol.toUpperCase()} ${l.id}: el generador escribe MQTT; para ${l.protocol.toUpperCase()} usa el bloque de la biblioteca a mano.`);
  if (plan.nodes.length > 1) notes.push(`Esta placa es ${plan.nodes.length} nodos de la red (${plan.nodes.map((n) => n.name).join(", ")}): compila una vez por nodo, cambiando NODE_NAME en main/net_config.h.`);

  // Etapa 21.5: the board's own LEDs, by the LEDC as the IM-V2's imv2_led component does (on the
  // board, the RGB LED did not light as plain GPIO outputs, and did by the LEDC). A timer of their
  // own (LEDC_TIMER_1, 8 bits) and the channels after the PWM parts'.
  const pwmCount = Math.min(8, plan.parts.filter((p) => p.role === "pwm").reduce((n, p) => n + Object.keys(p.pins).length, 0));
  const leds = plan.leds.filter((l) => l.pin.gpio !== undefined).slice(0, 8 - pwmCount);
  if (leds.length < plan.leds.length) notes.push("Algún LED de la placa quedó fuera: el LEDC tiene 8 canales y los usan los PWM del proyecto.");
  const color = (c: string) => leds.findIndex((l) => l.color === c);
  const rgb = color("red") >= 0 && color("green") >= 0 && color("blue") >= 0;

  const blocks = withDeps([...(sensors.blocks.length || plan.i2c ? ["firmlab-i2c"] : []), ...sensors.blocks, ...(net ? ["firmlab-wifi", "firmlab-mqtt"] : []), ...(proto ? ["telemetry-proto"] : [])], src);

  // board_pins.h: the one place that knows the board.
  const pins: string[] = [
    `/* Pines de ${plan.board.display.short} según el cableado del proyecto «${project}» (generado por FirmLab).`,
    ` * La aplicación es la única que sabe en qué placa corre: los bloques reciben estos números. */`,
    "#ifndef BOARD_PINS_H",
    "#define BOARD_PINS_H",
  ];
  if (plan.i2c) {
    pins.push(
      "",
      `/* El bus I²C que comparten los sensores. Lleva pull-ups (4,7 kΩ a 3,3 V); el driver activa los`,
      ` * internos por si acaso, pero son débiles (unos 45 kΩ). */`,
      "#define BOARD_I2C_PORT  0",
      `#define BOARD_I2C_SDA   ${plan.i2c.sda.gpio ?? -1}   /* ${plan.i2c.sda.label} */`,
      `#define BOARD_I2C_SCL   ${plan.i2c.scl.gpio ?? -1}   /* ${plan.i2c.scl.label} */`,
      "#define BOARD_I2C_HZ    100000",
    );
  }
  for (const p of plan.parts) {
    const rows = Object.entries(p.pins).filter(([s]) => !(p.role === "i2c" && /^(SDA|SCL)$/i.test(s)));
    if (rows.length === 0 && p.address === undefined) continue;
    pins.push("", `/* ${p.title} */`);
    for (const [signal, ref] of rows) {
      if (ref.gpio === undefined) notes.push(`${p.name}.${signal}: el pin ${ref.id} no es un GPIO de la ESP32-S3.`);
      pins.push(`#define ${upper(p.name)}_${upper(signal)}  ${ref.gpio ?? -1}   /* ${ref.label} */`);
    }
    if (p.address !== undefined) pins.push(`#define ${upper(p.name)}_ADDR  ${hex(p.address)}`);
  }
  if (leds.length) {
    pins.push("", `/* Los LED de la placa (${leds.map((l) => l.label).join(", ")})${leds.some((l) => l.activeLow) ? ": activos en bajo, se encienden con 0 V" : ""}. */`);
    leds.forEach((l, i) => pins.push(`#define BOARD_LED_${i}  ${l.pin.gpio}   /* ${l.label}${l.color ? `, ${l.color}` : ""}${l.activeLow ? ", activo en bajo" : ""} */`));
  }
  pins.push("", "#endif", "");

  const inc = [
    "#include <stdarg.h>",
    "#include <stdbool.h>",
    "#include <stdio.h>",
    "#include <string.h>",
    `#include "freertos/FreeRTOS.h"`,
    `#include "freertos/task.h"`,
    `#include "driver/gpio.h"`,
    ...(adcs.length ? [`#include "esp_adc/adc_oneshot.h"`] : []),
    ...(pwms.length || leds.length || own.imports.includes("driver/ledc.h") ? [`#include "driver/ledc.h"`] : []),
    ...(own.imports.includes("esp_rom_sys.h") ? [`#include "esp_rom_sys.h"`] : []),
    ...(own.imports.includes("esp_timer.h") && !net ? [`#include "esp_timer.h"`] : []),
    ...(plan.i2c ? [`#include "firmlab_i2c.h"`] : []),
    ...sensors.includes,
    ...(net ? [`#include "nvs_flash.h"`, `#include "esp_timer.h"`, `#include "firmlab_wifi.h"`, `#include "firmlab_mqtt.h"`, `#include "net_config.h"`] : []),
    ...(proto ? [`#include "telemetry_pb.h"`] : []),
    `#include "board_pins.h"`,
  ];
  const c: string[] = [header(plan, project), "", ...inc, ""];
  c.push(`/* Cada vuelta del lazo: ${plan.periodMs} ms${net ? " (el intervalo del enlace más rápido de la red)" : ""}. */`, `#define PERIOD_MS ${plan.periodMs}`, "");
  c.push("/* Todo lo que el programa imprime pasa por aquí: la consola serie (UART0 o el USB). */", "static void say(const char *fmt, ...) {", "    va_list ap;", "    va_start(ap, fmt);", "    vprintf(fmt, ap);", "    va_end(ap);", "}", "");
  if (own.globals.length) c.push(...own.globals, "");
  for (const lines of own.helpers.values()) c.push(...lines);
  if (plan.i2c) c.push("static firmlab_i2c_t i2c;", "static sensor_bus_t i2c_bus;");
  c.push(...sensors.globals);
  if (plan.i2c || sensors.globals.length) c.push("");

  if (outs.length || ins.length) {
    c.push("static void gpio_init(void) {");
    if (outs.length) {
      c.push(
        "    /* Salidas: LED (con su resistencia), relé (por su módulo, nunca la bobina directa). */",
        "    const gpio_config_t out = {",
        `        .pin_bit_mask = ${outs.map((p) => `(1ULL << ${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")})`).join(" | ")},`,
        "        .mode = GPIO_MODE_OUTPUT,",
        "    };",
        "    gpio_config(&out);",
      );
    }
    if (ins.length) {
      c.push(
        "    /* Entradas: el botón va a GND, así que el pull-up interno lo deja en 1 y apretado lee 0. */",
        "    const gpio_config_t in = {",
        `        .pin_bit_mask = ${ins.map((p) => `(1ULL << ${upper(p.name)}_${upper(Object.keys(p.pins)[0] ?? "")})`).join(" | ")},`,
        "        .mode = GPIO_MODE_INPUT,",
        "        .pull_up_en = GPIO_PULLUP_ENABLE,",
        "    };",
        "    gpio_config(&in);",
      );
    }
    c.push("}", "");
  }
  if (adcs.length) {
    c.push(
      "/* El ADC por «oneshot»: una lectura cuando se pide. ESP-IDF dice qué unidad y canal tiene cada",
      " * GPIO. Ojo: el ADC2 lo usa el Wi-Fi; con la radio encendida, usa pines del ADC1 (GPIO1–10). */",
      "static adc_oneshot_unit_handle_t adc_units[2];",
      "static int adc_read(int gpio) {",
      "    adc_unit_t unit;",
      "    adc_channel_t channel;",
      "    if (adc_oneshot_io_to_channel(gpio, &unit, &channel) != ESP_OK) return -1;",
      "    if (adc_units[unit] == NULL) {",
      "        const adc_oneshot_unit_init_cfg_t cfg = {.unit_id = unit};",
      "        if (adc_oneshot_new_unit(&cfg, &adc_units[unit]) != ESP_OK) return -1;",
      "    }",
      "    /* 12 dB de atenuación: mide de 0 a unos 3,1 V. */",
      "    const adc_oneshot_chan_cfg_t ch = {.atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_DEFAULT};",
      "    adc_oneshot_config_channel(adc_units[unit], channel, &ch);",
      "    int raw = -1;",
      "    adc_oneshot_read(adc_units[unit], channel, &raw);",
      "    return raw;",
      "}",
      "",
    );
  }
  const pwmSignals = pwms.flatMap((p) => Object.keys(p.pins).map((s) => ({ p, s })));
  if (pwmSignals.length) {
    c.push(
      "/* PWM con el LEDC: un timer de 1 kHz y 10 bits (0–1023), un canal por pin. */",
      "static void pwm_init(void) {",
      "    const ledc_timer_config_t timer = {.speed_mode = LEDC_LOW_SPEED_MODE, .duty_resolution = LEDC_TIMER_10_BIT,",
      "                                       .timer_num = LEDC_TIMER_0, .freq_hz = 1000, .clk_cfg = LEDC_AUTO_CLK};",
      "    ledc_timer_config(&timer);",
    );
    pwmSignals.slice(0, 8).forEach(({ p, s }, i) => {
      c.push(`    const ledc_channel_config_t ch${i} = {.gpio_num = ${upper(p.name)}_${upper(s)}, .speed_mode = LEDC_LOW_SPEED_MODE, .channel = LEDC_CHANNEL_${i}, .timer_sel = LEDC_TIMER_0, .duty = 0};`, `    ledc_channel_config(&ch${i});`);
    });
    c.push("}", "");
  }
  if (leds.length) {
    c.push(
      "/* Los LED de la placa por el LEDC: 1 kHz y 8 bits. Activo en bajo (ánodo común), el ciclo se",
      " * invierte: en 8 bits el 100 % es 256, no 255; con 255 el LED queda tenue cuando debe estar apagado.",
      " * BOARD_LED_BRIGHTNESS limita el brillo: a tope encandila. */",
      "#define BOARD_LED_BRIGHTNESS 40",
      `static const int board_led_pin[${leds.length}] = {${leds.map((_, i) => `BOARD_LED_${i}`).join(", ")}};`,
      `static const bool board_led_low[${leds.length}] = {${leds.map((l) => (l.activeLow ? "true" : "false")).join(", ")}};`,
      "",
      "/* El LED `i` con brillo `value` (0–255). */",
      "static void board_led(int i, uint8_t value) {",
      "    uint32_t duty = (uint32_t)value * BOARD_LED_BRIGHTNESS / 255;",
      `    ledc_set_duty(LEDC_LOW_SPEED_MODE, (ledc_channel_t)(${pwmCount} + i), board_led_low[i] ? 256 - duty : duty);`,
      `    ledc_update_duty(LEDC_LOW_SPEED_MODE, (ledc_channel_t)(${pwmCount} + i));`,
      "}",
      "",
      "static void board_leds_init(void) {",
      "    const ledc_timer_config_t timer = {.speed_mode = LEDC_LOW_SPEED_MODE, .duty_resolution = LEDC_TIMER_8_BIT,",
      "                                       .timer_num = LEDC_TIMER_1, .freq_hz = 1000, .clk_cfg = LEDC_AUTO_CLK};",
      "    ledc_timer_config(&timer);",
      `    for (int i = 0; i < ${leds.length}; i++) {`,
      `        const ledc_channel_config_t ch = {.gpio_num = board_led_pin[i], .speed_mode = LEDC_LOW_SPEED_MODE, .channel = (ledc_channel_t)(${pwmCount} + i),`,
      "                                          .timer_sel = LEDC_TIMER_1, .duty = board_led_low[i] ? 256 : 0};",
      "        ledc_channel_config(&ch);",
      "    }",
      "}",
      "",
    );
    if (rgb) {
      c.push(
        "/* El LED RGB de la placa: rojo, verde y azul de 0 a 255. */",
        "static void board_rgb(uint8_t r, uint8_t g, uint8_t b) {",
        `    board_led(${color("red")}, r);`,
        `    board_led(${color("green")}, g);`,
        `    board_led(${color("blue")}, b);`,
        "}",
        "",
      );
    }
  }
  if (plan.i2c) {
    c.push(
      "static void sensors_init(void) {",
      "    const firmlab_i2c_config_t config = {",
      "        .port = BOARD_I2C_PORT, .scl_io = BOARD_I2C_SCL, .sda_io = BOARD_I2C_SDA,",
      "        .freq_hz = BOARD_I2C_HZ, .internal_pullups = true,",
      "    };",
      "    if (firmlab_i2c_init(&i2c, &config) != ESP_OK) {",
      `        say("I2C: no se pudo iniciar el bus\\n");`,
      "        return;",
      "    }",
      "    firmlab_i2c_sensor_bus(&i2c, &i2c_bus);",
      "    const sensor_bus_t *bus = &i2c_bus;",
      "    (void)bus;",
      ...sensors.init,
      "}",
      "",
    );
  }
  if (net) {
    c.push(
      "/* La red: Wi-Fi con reintentos (bloque firmlab-wifi) y MQTT (bloque firmlab-mqtt) hacia el broker",
      " * del proyecto. Los datos de la red están en net_config.h, que no se sube a git. */",
      "static bool net_init(void) {",
      "    nvs_flash_init();",
      "    const firmlab_wifi_config_t wifi = {.ssid = NET_WIFI_SSID, .password = NET_WIFI_PASSWORD};",
      "    firmlab_wifi_start(&wifi);",
      "    if (!firmlab_wifi_wait_connected(20000)) {",
      `        say("Wi-Fi: sin conexión; sigo sin red\\n");`,
      "        return false;",
      "    }",
      "    const firmlab_mqtt_config_t mqtt = {.uri = NET_BROKER_URI, .node = NODE_NAME};",
      "    firmlab_mqtt_start(&mqtt);",
      "    return firmlab_mqtt_wait_connected(10000);",
      "}",
      "",
      "static void publish(uint32_t seq) {",
    );
    const tel = sensors.telemetry;
    if (proto) {
      c.push(
        "    /* Telemetría en protobuf (bloque telemetry-proto): la misma que decodifica la Pi. */",
        "    telemetry_t msg = {0};",
        "    strncpy(msg.node, NODE_NAME, sizeof msg.node - 1);",
        "    msg.seq = seq;",
        ...(tel.temperature ? [`    msg.temperature_c = ${tel.temperature};`] : []),
        ...(tel.humidity ? [`    msg.humidity_pct = ${tel.humidity};`] : []),
        ...(tel.pressure ? [`    msg.pressure_hpa = ${tel.pressure};`] : []),
        ...(tel.acc ? [`    msg.acc_x_g = ${tel.acc}[0] / 1000.0f;`, `    msg.acc_y_g = ${tel.acc}[1] / 1000.0f;`, `    msg.acc_z_g = ${tel.acc}[2] / 1000.0f;`] : []),
        "    msg.time_sent_us = (uint64_t)esp_timer_get_time();",
        "    uint8_t buf[96];",
        "    size_t len = telemetry_encode(&msg, buf, sizeof buf);",
      );
    } else {
      c.push(
        "    /* Telemetría en JSON: más grande que protobuf, pero se lee a simple vista. */",
        "    char buf[160];",
        `    size_t len = (size_t)snprintf(buf, sizeof buf, "{\\"node\\":\\"%s\\",\\"seq\\":%lu${tel.temperature ? `,\\"temperature_c\\":%.2f` : ""}}", NODE_NAME, (unsigned long)seq${tel.temperature ? `, (double)(${tel.temperature})` : ""});`,
      );
    }
    for (const m of plan.publish.filter((x) => x.node === node)) {
      c.push(`    firmlab_mqtt_publish(${quote(m.topic.replace(node, "%NODE%")).replace("%NODE%", `" NODE_NAME "`)}, buf, len, ${m.qos}, ${m.retain ? "true" : "false"});`);
    }
    if (!plan.publish.some((x) => x.node === node)) c.push("    (void)buf;", "    (void)len;");
    c.push("}", "");
  }

  c.push("void app_main(void) {", `    say("\\n${plan.board.display.short}: proyecto «${project}» (FirmLab)\\n");`);
  if (outs.length || ins.length) c.push("    gpio_init();");
  if (pwmSignals.length) c.push("    pwm_init();");
  if (leds.length) {
    c.push("    board_leds_init();");
    c.push(rgb ? "    board_rgb(0, 0, 255);   /* azul: arrancando */" : "    board_led(0, 255);   /* encendido: arrancando */");
  }
  c.push(...own.setup);
  if (plan.i2c) c.push("    sensors_init();");
  if (net) c.push("    const bool online = net_init();");
  c.push("", "    for (uint32_t seq = 0;; seq++) {");
  if (leds.length) {
    c.push(
      rgb
        ? "        board_rgb(0, (seq & 1) ? 255 : 0, 0);   /* LED de la placa: verde que parpadea, el programa corre */"
        : "        board_led(0, (seq & 1) ? 255 : 0);   /* LED de la placa: parpadea, el programa corre */",
    );
  }
  for (const p of outs) {
    const s = Object.keys(p.pins)[0] ?? "";
    c.push(`        gpio_set_level(${upper(p.name)}_${upper(s)}, seq & 1);   /* ${p.title}: cambia en cada vuelta */`);
  }
  for (const p of ins) {
    const s = Object.keys(p.pins)[0] ?? "";
    c.push(`        say("${p.name}: %s\\n", gpio_get_level(${upper(p.name)}_${upper(s)}) == 0 ? "apretado" : "suelto");`);
  }
  for (const p of adcs) {
    const s = Object.entries(p.pins).find(() => true)?.[0] ?? "";
    c.push(`        say("${p.name}: %d de 4095\\n", adc_read(${upper(p.name)}_${upper(s)}));`);
  }
  pwmSignals.slice(0, 8).forEach((_, i) => {
    c.push(`        ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_${i}, (seq * ${64 + i * 32}u) % 1024u);`, `        ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_${i});`);
  });
  c.push(...own.loop);
  if (plan.i2c) c.push(...sensors.read.map((l) => `    ${l}`));
  if (net) c.push("        if (online) publish(seq);");
  c.push("        vTaskDelay(pdMS_TO_TICKS(PERIOD_MS));", "    }", "}", "");

  const requires = [
    "esp_driver_gpio",
    ...(adcs.length ? ["esp_adc"] : []),
    ...(pwmSignals.length || leds.length || own.imports.includes("driver/ledc.h") ? ["esp_driver_ledc"] : []),
    ...(net || own.imports.includes("esp_timer.h") ? ["nvs_flash", "esp_timer"].filter((x) => net || x === "esp_timer") : []),
    ...blocks,
  ];
  const files: Record<string, string> = {
    "CMakeLists.txt": [
      `# ${plan.board.display.short} — proyecto «${project}», generado por FirmLab. ESP-IDF 5.5:`,
      "#   idf.py set-target esp32s3 && idf.py build flash monitor",
      "cmake_minimum_required(VERSION 3.16)",
      "include($ENV{IDF_PATH}/tools/cmake/project.cmake)",
      `project(${name})`,
      "",
    ].join("\n"),
    "main/CMakeLists.txt": [`idf_component_register(SRCS "app_main.c"`, `                       INCLUDE_DIRS "."`, `                       REQUIRES ${requires.join(" ")})`, ""].join("\n"),
    "main/app_main.c": c.join("\n"),
    "main/board_pins.h": pins.join("\n"),
    "main/idf_component.yml": ["# Sin dependencias del registro de componentes: los bloques van en components/ y el resto es", "# de ESP-IDF. Así compila sin Internet.", "dependencies:", '  idf: ">=5.5"', ""].join("\n"),
    "sdkconfig.defaults": [
      "# ESP32-S3 con 16 MB de flash; FreeRTOS a 1 kHz para que vTaskDelay(1 ms) sea 1 ms.",
      'CONFIG_IDF_TARGET="esp32s3"',
      "CONFIG_ESPTOOLPY_FLASHSIZE_16MB=y",
      "CONFIG_FREERTOS_HZ=1000",
      "CONFIG_ESP_CONSOLE_UART_DEFAULT=y",
      "",
    ].join("\n"),
  };
  if (net) {
    files["main/net_config.h"] = [
      "/* La red del laboratorio: pon tus datos y NO subas este archivo a git (agrégalo a .gitignore). */",
      "#ifndef NET_CONFIG_H",
      "#define NET_CONFIG_H",
      `#define NET_WIFI_SSID      "mi-red"`,
      `#define NET_WIFI_PASSWORD  "mi-clave"`,
      `#define NET_BROKER_URI     "mqtt://192.168.1.10:1883"   /* la IP del broker (la Pi), no localhost */`,
      `/* El nombre del nodo en la red: el client id de MQTT y el «node» de la telemetría.${plan.nodes.length > 1 ? ` Esta placa es ${plan.nodes.map((n) => n.name).join(", ")}: compila una vez con cada nombre.` : ""} */`,
      `#define NODE_NAME          ${quote(node)}`,
      "#endif",
      "",
    ].join("\n");
  }
  for (const id of blocks) {
    const meta = src.blockMeta(id);
    const all = src.blockFiles(id) ?? {};
    for (const f of meta?.files ?? []) {
      const text = all[f];
      if (text !== undefined) files[`components/${id}/${f}`] = text;
      else notes.push(`Falta ${f} del bloque ${id}.`);
    }
  }
  files[".gitignore"] = `build/\nsdkconfig\nsdkconfig.old\n${net ? "main/net_config.h\n" : ""}`;
  return { board: plan.board.id, family: "esp-idf", dir: plan.board.id, main: "main/app_main.c", files, blocks, notes };
}
