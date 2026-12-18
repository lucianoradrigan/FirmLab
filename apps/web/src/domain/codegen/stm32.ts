import { cSensors } from "./c-sensors";
import { stm32Parts } from "./part-code";
import { type BoardPlan, hex, type PinRef, upper } from "./plan";
import type { GeneratedBoard, Sources } from "./types";

// Etapa 20.4: a NUCLEO-G474RE project with ST's HAL, on the template of packs/firmware/nucleo-g474re
// (the CubeMX-style project the ST-2x labs build in): its src/main.c sets the clocks, USART2,
// TIM3, ADC1 and I2C1 and calls project_main(), which is generated here in src/lab/. The I²C
// sensors use the library's C drivers over a sensor_bus_t made with the HAL.

const pinOf = (r: PinRef) => `GPIO_PIN_${r.bit ?? 0}`;
const portOf = (r: PinRef) => `GPIO${r.port ?? "A"}`;

export function stm32(plan: BoardPlan, project: string, src: Sources): GeneratedBoard {
  const notes: string[] = [];
  const sensors = cSensors(plan.parts);
  const outs = plan.parts.filter((p) => p.role === "out");
  const ins = plan.parts.filter((p) => p.role === "in");
  const adcs = plan.parts.filter((p) => p.role === "adc");
  const pwms = plan.parts.filter((p) => p.role === "pwm").flatMap((p) => Object.entries(p.pins).map(([s, ref]) => ({ p, s, ref })));
  if (plan.publish.length || plan.subscribe.length || plan.otherLinks.length) notes.push("La NUCLEO no tiene radio: los enlaces de red del proyecto quedan fuera de su programa.");
  if (plan.i2c && !(plan.i2c.sda.id === "PB9" && plan.i2c.scl.id === "PB8")) {
    notes.push(`La plantilla usa I2C1 en PB9 (SDA, D14) y PB8 (SCL, D15); el proyecto lo cablea en ${plan.i2c.sda.label}/${plan.i2c.scl.label}: cambia HAL_I2C_MspInit en src/main.c o mueve los cables.`);
  }
  for (const p of plan.parts.filter((x) => x.role === "other")) notes.push(`${p.title} (${p.name}): el generador todavía no escribe su código; sus pines están en include/project_pins.h.`);
  for (const p of adcs) for (const [s, ref] of Object.entries(p.pins)) if (ref.adc1 === undefined) notes.push(`${p.name}.${s}: ${ref.label} no es una entrada del ADC1 (usa A0/PA0 o A1/PA1).`);
  for (const { p, s, ref } of pwms) if (ref.id !== "PA6") notes.push(`${p.name}.${s}: la plantilla saca PWM solo por PA6 (TIM3 CH1); en ${ref.label} el programa lo enciende y apaga.`);

  const h: string[] = [
    `/* Pines de la NUCLEO-G474RE según el cableado del proyecto «${project}» (generado por FirmLab). */`,
    "#ifndef PROJECT_PINS_H",
    "#define PROJECT_PINS_H",
  ];
  for (const p of plan.parts) {
    const rows = Object.entries(p.pins).filter(([s]) => !(p.role === "i2c" && /^(SDA|SCL)$/i.test(s)));
    if (rows.length === 0 && p.address === undefined) continue;
    h.push("", `/* ${p.title} */`);
    for (const [s, ref] of rows) {
      if (ref.port === undefined) notes.push(`${p.name}.${s}: el pin ${ref.id} no es un pin de puerto.`);
      h.push(`#define ${upper(p.name)}_${upper(s)}_PORT  ${portOf(ref)}   /* ${ref.label} */`, `#define ${upper(p.name)}_${upper(s)}_PIN   ${pinOf(ref)}`);
      if (ref.adc1 !== undefined) h.push(`#define ${upper(p.name)}_${upper(s)}_ADC   ADC_CHANNEL_${ref.adc1}`);
    }
    if (p.address !== undefined) h.push(`#define ${upper(p.name)}_ADDR  ${hex(p.address)}`);
  }
  h.push("", "#endif", "");

  const ports = [...new Set(plan.parts.flatMap((p) => Object.values(p.pins)).map((r) => r.port).filter((x): x is string => !!x))].sort();
  const c: string[] = [
    `/* NUCLEO-G474RE — proyecto «${project}». Generado por FirmLab a partir del proyecto: los pines salen`,
    " * del cableado (include/project_pins.h). src/main.c, de la plantilla, inicializa relojes, USART2,",
    " * TIM3, ADC1 e I2C1 y llama a project_main(). Si cambias un cable en FirmLab, vuelve a generar. */",
    `#include "main.h"`,
    "#include <stdarg.h>",
    "#include <stdbool.h>",
    "#include <stdio.h>",
    `#include "project_pins.h"`,
    ...(plan.i2c ? [`#include "sensor_bus.h"`] : []),
    ...sensors.includes,
    "",
    `#define PERIOD_MS ${plan.periodMs}`,
    "",
    "/* Todo lo que el programa imprime sale por USART2 (el puerto serie del ST-LINK, 115200). */",
    "static void say(const char *fmt, ...) {",
    "    char buf[128];",
    "    va_list ap;",
    "    va_start(ap, fmt);",
    "    int n = vsnprintf(buf, sizeof buf, fmt, ap);",
    "    va_end(ap);",
    "    if (n > (int)sizeof buf - 1) n = (int)sizeof buf - 1;",
    "    if (n > 0) HAL_UART_Transmit(&huart2, (const uint8_t *)buf, (uint16_t)n, 100);",
    "}",
    "",
  ];
  if (plan.i2c) {
    c.push(
      "/* El bus de los drivers, hecho con la HAL: HAL_I2C_Mem_Read/Write son la transacción de registro. */",
      "static int hal_read(void *ctx, uint8_t addr, uint8_t reg, uint8_t *data, size_t len) {",
      "    (void)ctx;",
      "    return HAL_I2C_Mem_Read(&hi2c1, (uint16_t)(addr << 1), reg, I2C_MEMADD_SIZE_8BIT, data, (uint16_t)len, 50) == HAL_OK ? SENSOR_OK : SENSOR_ERR_BUS;",
      "}",
      "static int hal_write(void *ctx, uint8_t addr, uint8_t reg, const uint8_t *data, size_t len) {",
      "    (void)ctx;",
      "    return HAL_I2C_Mem_Write(&hi2c1, (uint16_t)(addr << 1), reg, I2C_MEMADD_SIZE_8BIT, (uint8_t *)data, (uint16_t)len, 50) == HAL_OK ? SENSOR_OK : SENSOR_ERR_BUS;",
      "}",
      "static void hal_delay(void *ctx, uint32_t ms) {",
      "    (void)ctx;",
      "    HAL_Delay(ms);",
      "}",
      "static const sensor_bus_t i2c_bus = {hal_read, hal_write, hal_delay, NULL, 0};",
      ...sensors.globals,
      "",
    );
  }
  if (adcs.length) {
    c.push(
      "/* Una lectura del ADC1 (12 bits, 0–4095) en el canal pedido, por software. */",
      "static uint32_t adc_read(uint32_t channel) {",
      "    ADC_ChannelConfTypeDef ch = {0};",
      "    ch.Channel = channel;",
      "    ch.Rank = ADC_REGULAR_RANK_1;",
      "    ch.SamplingTime = ADC_SAMPLETIME_47CYCLES_5;",
      "    ch.SingleDiff = ADC_SINGLE_ENDED;",
      "    ch.OffsetNumber = ADC_OFFSET_NONE;",
      "    HAL_ADC_ConfigChannel(&hadc1, &ch);",
      "    HAL_ADC_Start(&hadc1);",
      "    HAL_ADC_PollForConversion(&hadc1, 10);",
      "    uint32_t v = HAL_ADC_GetValue(&hadc1);",
      "    HAL_ADC_Stop(&hadc1);",
      "    return v;",
      "}",
      "",
    );
  }
  const gpioInit = (r: PinRef, mode: string, pull: string, comment: string) => [
    `    {   /* ${comment} */`,
    "        GPIO_InitTypeDef g = {0};",
    `        g.Pin = ${pinOf(r)};`,
    `        g.Mode = ${mode};`,
    `        g.Pull = ${pull};`,
    "        g.Speed = GPIO_SPEED_FREQ_LOW;",
    `        HAL_GPIO_Init(${portOf(r)}, &g);`,
    "    }",
  ];
  // Etapa 23.4: the parts with code of their own (servo, motor, strip, HC-SR04, keypad…).
  const own = stm32Parts(plan.parts.filter((p) => p.role === "part"), gpioInit);
  notes.push(...own.notes);
  if (own.globals.length) c.push(...own.globals, "");
  for (const lines of own.helpers.values()) c.push(...lines);
  c.push("void project_main(void) {", `    say("\\r\\nNUCLEO-G474RE: proyecto «${project}» (FirmLab)\\r\\n");`);
  for (const port of ports) c.push(`    __HAL_RCC_GPIO${port}_CLK_ENABLE();`);
  for (const p of outs) for (const [, r] of Object.entries(p.pins)) c.push(...gpioInit(r, "GPIO_MODE_OUTPUT_PP", "GPIO_NOPULL", `${p.title}: salida`));
  for (const p of ins) for (const [, r] of Object.entries(p.pins)) c.push(...gpioInit(r, "GPIO_MODE_INPUT", "GPIO_PULLUP", `${p.title}: entrada con pull-up, a GND`));
  for (const p of adcs) for (const [, r] of Object.entries(p.pins)) c.push(...gpioInit(r, "GPIO_MODE_ANALOG", "GPIO_NOPULL", `${p.title}: entrada analógica`));
  for (const { p, ref } of pwms) if (ref.id !== "PA6") c.push(...gpioInit(ref, "GPIO_MODE_OUTPUT_PP", "GPIO_NOPULL", `${p.title}: sin timer en este pin, salida digital`));
  if (pwms.some((x) => x.ref.id === "PA6")) c.push("    HAL_TIM_PWM_Start(&htim3, TIM_CHANNEL_1);   /* PA6: TIM3 CH1 a 1 kHz, periodo 999 */");
  c.push(...own.setup);
  if (plan.i2c) c.push("    const sensor_bus_t *bus = &i2c_bus;", "    (void)bus;", ...sensors.init);
  c.push("", "    for (uint32_t seq = 0;; seq++) {");
  for (const p of outs) for (const [s] of Object.entries(p.pins)) c.push(`        HAL_GPIO_WritePin(${upper(p.name)}_${upper(s)}_PORT, ${upper(p.name)}_${upper(s)}_PIN, (seq & 1) ? GPIO_PIN_SET : GPIO_PIN_RESET);`);
  for (const p of ins) for (const [s] of Object.entries(p.pins)) c.push(`        say("${p.name}: %s\\r\\n", HAL_GPIO_ReadPin(${upper(p.name)}_${upper(s)}_PORT, ${upper(p.name)}_${upper(s)}_PIN) == GPIO_PIN_RESET ? "apretado" : "suelto");`);
  for (const p of adcs) for (const [s, r] of Object.entries(p.pins)) if (r.adc1 !== undefined) c.push(`        say("${p.name}: %lu de 4095\\r\\n", (unsigned long)adc_read(${upper(p.name)}_${upper(s)}_ADC));`);
  for (const { p, s, ref } of pwms) {
    if (ref.id === "PA6") c.push("        __HAL_TIM_SET_COMPARE(&htim3, TIM_CHANNEL_1, (seq * 50u) % 1000u);");
    else c.push(`        HAL_GPIO_TogglePin(${upper(p.name)}_${upper(s)}_PORT, ${upper(p.name)}_${upper(s)}_PIN);`);
  }
  c.push(...own.loop);
  if (plan.i2c) c.push(...sensors.read.map((l) => `    ${l}`.replace(/\\n"/g, '\\r\\n"')));
  c.push("        HAL_Delay(PERIOD_MS);", "    }", "}", "");

  const ini = (src.template("nucleo-g474re", "platformio.ini") ?? "")
    .replace("-DLAB_ENTRY=${sysenv.LAB_ENTRY}", "-DLAB_ENTRY=project_main")
    .replace("-DLAB_ENTRY_${sysenv.LAB_ENTRY}", "-DLAB_ENTRY_project_main");
  const files: Record<string, string> = {
    "platformio.ini": `; Proyecto «${project}», generado por FirmLab sobre la plantilla de la NUCLEO-G474RE.\n; pio run -t upload && pio device monitor -b 115200\n${ini}`,
    "include/main.h": src.template("nucleo-g474re", "include/main.h") ?? "",
    "include/project_pins.h": h.join("\n"),
    "src/main.c": src.template("nucleo-g474re", "src/main.c") ?? "",
    "src/lab/project.c": c.join("\n"),
  };
  if (!files["src/main.c"]) notes.push("Falta la plantilla src/main.c de la NUCLEO.");
  const blocks: string[] = [];
  if (plan.i2c) {
    const sensorBus = src.blockFiles("firmlab-i2c")?.["include/sensor_bus.h"];
    if (sensorBus) files["src/lab/sensor_bus.h"] = sensorBus;
    for (const id of sensors.blocks) {
      blocks.push(id);
      const all = src.blockFiles(id) ?? {};
      for (const f of src.blockMeta(id)?.files ?? []) {
        if (f.endsWith("CMakeLists.txt")) continue;
        const text = all[f];
        if (text === undefined) notes.push(`Falta ${f} del bloque ${id}.`);
        else files[`src/lab/${f.split("/").pop() ?? f}`] = text;
      }
    }
  }
  return { board: plan.board.id, family: "stm32-hal", dir: plan.board.id, main: "src/lab/project.c", files, blocks, notes };
}
