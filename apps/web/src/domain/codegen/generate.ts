import type { ModulePack } from "@firmlab/pack-schema/module";
import type { Framework } from "@firmlab/pack-schema/variants";
import type { ProjectState } from "../integration";
import { checkIot } from "../iot";
import { type Catalog, checkWiring, severityOf } from "../project-wiring";
import { arduino } from "./arduino";
import { espIdf } from "./esp-idf";
import { type BoardPlan, type Family, planBoard } from "./plan";
import { python } from "./python";
import { stm32 } from "./stm32";
import type { GeneratedBoard, GenerateResult, Sources } from "./types";

// Etapa 20.4: from a project (boards, parts, pins, links and IoT parameters) to one complete
// project per board, ready to build: ESP-IDF for the ESP32-S3 and the IM-V2, ST's HAL for the
// NUCLEO, an Arduino sketch for the Uno, Python for the Raspberry Pi. The checks of Etapa 13 run
// first: with an error in the wiring or in the network, nothing is generated. The generator writes
// its own files; what the student wrote in the project is never touched.

const WRITERS: Readonly<Record<Family, (plan: BoardPlan, project: string, src: Sources) => GeneratedBoard>> = {
  "esp-idf": espIdf,
  "stm32-hal": stm32,
  arduino,
  python,
};

/** How to build and flash each family, for LEEME.md. */
const HOWTO: Readonly<Record<Family, readonly string[]>> = {
  "esp-idf": [
    "Proyecto **ESP-IDF 5.5** (`idf.py`). Con ESP-IDF instalado (o en Docker con `espressif/idf:v5.5.5`):",
    "",
    "```sh",
    "idf.py set-target esp32s3",
    "idf.py build",
    "idf.py -p /dev/ttyACM0 flash monitor   # en Windows, COM3 o el que sea",
    "```",
    "",
    "Los bloques de la biblioteca de FirmLab están en `components/`; ESP-IDF los encuentra solo.",
  ],
  "stm32-hal": [
    "Proyecto **PlatformIO** con la HAL de ST (`framework = stm32cube`), sobre la plantilla de FirmLab:",
    "",
    "```sh",
    "pio run -t upload",
    "pio device monitor -b 115200",
    "```",
    "",
    "`src/main.c` es la plantilla (relojes, USART2, TIM3, ADC1, I2C1); tu programa empieza en `project_main()`, en `src/lab/project.c`.",
  ],
  arduino: [
    "**Sketch de Arduino.** Abre la carpeta del sketch en el IDE de Arduino, elige «Arduino Uno» y el puerto, y sube.",
    "Con `arduino-cli`:",
    "",
    "```sh",
    "arduino-cli compile -b arduino:avr:uno <carpeta-del-sketch>",
    "arduino-cli upload -b arduino:avr:uno -p /dev/ttyACM0 <carpeta-del-sketch>",
    "```",
    "",
    "Los drivers de los sensores (`.c` y `.h`) van en la misma carpeta: el IDE los compila con el sketch.",
  ],
  python: [
    "**Programa en Python** para Raspberry Pi OS (Bookworm o posterior):",
    "",
    "```sh",
    "python3 -m venv --system-site-packages .venv   # deja ver lgpio, que trae Raspberry Pi OS",
    ". .venv/bin/activate",
    "pip install -r requirements.txt",
    "python3 main.py",
    "```",
    "",
    "Activa el I2C antes, si el proyecto lo usa: `sudo raspi-config` → Interface Options → I2C.",
  ],
};

export interface GenerateOptions {
  readonly name: string;
  readonly moduleText: (module: ModulePack) => string;
  /** Etapa 22: the framework of each board (board id → framework), when not its own. */
  readonly frameworks?: Readonly<Record<string, Framework>>;
}

/** The errors that stop the generator: the same checks the project page shows, errors only. */
export function blockingErrors(state: ProjectState, cat: Catalog): string[] {
  const wiring = checkWiring(state, cat).filter((w) => severityOf(w) === "error").map((w) => `wiring:${w.kind}`);
  const iot = state.iot ? checkIot(state.iot).filter((w) => ["unknownNode", "selfLink", "noBroker", "badTopic", "badFilter", "badPort", "badUuid"].includes(w.kind)).map((w) => `iot:${w.kind}`) : [];
  return [...wiring, ...iot];
}

export function generateProject(state: ProjectState, cat: Catalog, src: Sources, opts: GenerateOptions): GenerateResult {
  const errors = blockingErrors(state, cat);
  if (errors.length) return { ok: false, errors };
  const boards: GeneratedBoard[] = [];
  const skipped: string[] = [];
  for (const id of state.boards) {
    const plan = planBoard(state, id, cat, opts.moduleText, opts.frameworks?.[id]);
    if (!plan) {
      skipped.push(id);
      continue;
    }
    const out = WRITERS[plan.family](plan, opts.name, src);
    boards.push({ ...out, files: { ...out.files, "LEEME.md": readme(out, plan, opts.name) } });
  }
  return { ok: true, boards, skipped };
}

function readme(out: GeneratedBoard, plan: BoardPlan, project: string): string {
  const lines = [
    `# ${plan.board.display.short} — «${project}»`,
    "",
    "Generado por FirmLab a partir del proyecto: placas, piezas, cableado y red. Los pines salen del",
    "cableado; si cambias un cable en FirmLab, vuelve a generar. Lo que escribiste tú en el proyecto",
    "no se toca: FirmLab te muestra las diferencias y tú decides qué tomar.",
    "",
    "## Compilar y cargar",
    "",
    ...howto(plan),
    "",
    "## Qué hay",
    "",
    `- \`${out.main}\`: el programa, comentado.`,
    ...plan.parts.map((p) => `- ${p.title}: ${Object.entries(p.pins).map(([s, r]) => `${s} → ${r.label}`).join(", ")}${p.address !== undefined ? `, I²C 0x${p.address.toString(16)}` : ""}.`),
    ...(out.blocks.length ? [`- Bloques de la biblioteca: ${out.blocks.map((b) => `\`${b}\``).join(", ")} (MIT; los adaptados conservan su crédito en el encabezado).`] : []),
    ...(plan.publish.length ? [`- Publica por MQTT: ${plan.publish.map((m) => `\`${m.topic}\` (QoS ${m.qos}, ${m.format}, cada ${m.intervalMs} ms)`).join("; ")}.`] : []),
    ...(plan.subscribe.length ? [`- Se suscribe a: ${plan.subscribe.map((s) => `\`${s.filter}\``).join(", ")}.`] : []),
  ];
  if (out.notes.length) lines.push("", "## Lo que falta hacer a mano", "", ...out.notes.map((n) => `- ${n}`));
  lines.push("", "## Simular", "", simulate(plan), "");
  return lines.join("\n");
}

const SIMULATE: Readonly<Record<Family, string>> = {
  "esp-idf": "En FirmLab, los drivers de los sensores de este proyecto corren en WebAssembly (labs SEN‑01…05) contra los modelos medidos; la red, en la simulación de Proyectos.",
  "stm32-hal": "La NUCLEO se emula en Renode desde el servidor del curso (perfiles Standard y Full).",
  arduino: "El sketch compila en el runner de FirmLab y corre en avr8js, en el navegador, con los mismos modelos de sensor.",
  python: "El programa corre tal cual en el emulador de la Pi de FirmLab (Pyodide), con gpiozero, smbus2 y paho simulados.",
};

// Etapa 22: the Arduino writer also writes for the ESP32-S3 (Arduino-ESP32) and the NUCLEO
// (STM32duino); those projects carry a platformio.ini, and LEEME.md says how to use it.
const ARDUINO_CORE_HOWTO: Readonly<Record<string, readonly string[]>> = {
  esp32s3: [
    "**Sketch de Arduino-ESP32** (core 3.3.12, el de pioarduino 55.03.312). Con PlatformIO, en esta carpeta:",
    "",
    "```sh",
    "pio run -t upload",
    "pio device monitor -b 115200",
    "```",
    "",
    "En el IDE de Arduino: instala «esp32» de Espressif (3.3.x), elige «ESP32S3 Dev Module» y abre la carpeta del sketch.",
    "La placa es de 3,3 V: ningún pin tolera 5 V.",
  ],
  stm32g474: [
    "**Sketch de STM32duino** (Arduino_Core_STM32 2.12.0, `ststm32@19.6.0`). Con PlatformIO, en esta carpeta:",
    "",
    "```sh",
    "pio run -t upload        # por el ST-LINK de la NUCLEO",
    "pio device monitor -b 115200",
    "```",
    "",
    "En el IDE de Arduino: instala «STM32 MCU based boards» (STMicroelectronics), elige Nucleo-64 → Nucleo G474RE.",
    "`platformio.ini` pone Serial en USART2 (PA2/PA3), el puerto del ST-LINK, como la HAL.",
  ],
};

const howto = (plan: BoardPlan): readonly string[] =>
  plan.family === "arduino" ? (ARDUINO_CORE_HOWTO[plan.board.mcu] ?? HOWTO.arduino) : HOWTO[plan.family];

function simulate(plan: BoardPlan): string {
  if (plan.family === "arduino" && plan.board.mcu === "esp32s3")
    return "Compila con el runner de FirmLab como las variantes Arduino-ESP32 (ESPA-0x); la placa corre en QEMU (sin ADC, Wi-Fi ni BLE), también desde el proyecto, con «Simular». Los drivers de los sensores son los mismos que en ESP-IDF.";
  if (plan.family === "arduino" && plan.board.mcu === "stm32g474")
    return "La NUCLEO con STM32duino corre en el mismo Renode que la HAL (salvo el I²C de Wire: ver docs/paridad-frameworks.md).";
  return SIMULATE[plan.family];
}

/** Every file of the generated project, under `<board>/`, plus a LEEME.md at the root. */
export function projectFiles(name: string, boards: readonly GeneratedBoard[]): Record<string, string> {
  const files: Record<string, string> = {
    "LEEME.md": [
      `# «${name}»`,
      "",
      "Un proyecto por placa, generado por FirmLab. Cada carpeta tiene su propio `LEEME.md` con cómo",
      "compilar y cargar.",
      "",
      ...boards.map((b) => `- \`${b.dir}/\`: ${b.family === "esp-idf" ? "ESP-IDF" : b.family === "stm32-hal" ? "HAL de ST (PlatformIO)" : b.family === "arduino" ? "sketch de Arduino" : "Python"}.`),
      "",
    ].join("\n"),
  };
  for (const b of boards) for (const [path, text] of Object.entries(b.files)) files[`${b.dir}/${path}`] = text;
  return files;
}
