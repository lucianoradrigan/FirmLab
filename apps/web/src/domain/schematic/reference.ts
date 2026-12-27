import { connectPart, uartRole } from "../connections/autowire";
import { linkWires } from "../connections/buses";
import { fixOf } from "../connections/fixes";
import type { Part, ProjectState } from "../integration";
import { type Catalog, checkWiring } from "../project-wiring";

// Etapa 26.3: the six projects the schematic is measured on (quality tests, captures, KiCad's ERC),
// wired as a student would with «Agregar y conectar» and the one-click fixes.

export interface ReferenceProject {
  readonly id: string;
  readonly name: string;
  readonly state: ProjectState;
}

function build(cat: Catalog, boards: string[], parts: readonly [string, string, Part["options"]?][], links: readonly [string, string, string][] = []): ProjectState {
  let p: ProjectState = {
    boards,
    increments: [],
    links: links.map(([from, to, bus]) => ({ from, to, bus: bus as ProjectState["links"][number]["bus"], wires: linkWires(cat, from, to, bus) })),
    parts: [],
  };
  parts.forEach(([module, board, options], i) => {
    const part: Part = { id: `p${i + 1}`, module, board, pins: {}, ...(options ? { options } : {}) };
    const c = connectPart(p, cat, part);
    p = { ...p, parts: [...(p.parts ?? []), { ...part, pins: c.pins, ...(c.address !== undefined ? { address: c.address } : {}) }] };
  });
  // Every fix FirmLab offers (the HC-SR04's divider…).
  for (let round = 0; round < 8; round++) {
    const w = checkWiring(p, cat, { uartRole: (b, pin) => uartRole(cat, b, pin) }).find((x) => fixOf(p, cat, x));
    if (!w) break;
    p = fixOf(p, cat, w) ?? p;
  }
  return p;
}

export function referenceProjects(cat: Catalog): ReferenceProject[] {
  const esp = "esp32-s3-devkitc1";
  const pi = "raspberry-pi-5";
  const nucleo = "nucleo-g474re";
  const uno = "arduino-uno-r3";
  return [
    {
      id: "esp32-3",
      name: "ESP32: sensor, pantalla y distancia",
      state: build(
        cat,
        [esp],
        [
          ["bme688", esp],
          ["st7789", esp],
          ["hc-sr04", esp],
        ],
      ),
    },
    {
      id: "nucleo-i2c-uart",
      name: "NUCLEO: I²C y UART",
      state: build(
        cat,
        [nucleo, pi],
        [
          ["bme688", nucleo],
          ["ssd1306", nucleo],
        ],
        [[nucleo, pi, "uart"]],
      ),
    },
    {
      id: "pi5-i2c-spi",
      name: "Pi 5: I²C y SPI",
      state: build(
        cat,
        [pi],
        [
          ["bme688", pi],
          ["st7789", pi],
          ["microsd-spi", pi],
        ],
      ),
    },
    {
      id: "uno-colegio",
      name: "Uno: cuatro piezas de Colegio",
      state: build(
        cat,
        [uno],
        [
          ["led", uno],
          ["button", uno, { pullup: "external" }],
          ["potentiometer", uno],
          ["ldr", uno],
        ],
      ),
    },
    {
      id: "imv2",
      name: "IM-V2: sus sensores",
      state: build(
        cat,
        ["im-v2"],
        [
          ["bme688", "im-v2"],
          ["bmm350", "im-v2"],
          ["led", "im-v2"],
        ],
      ),
    },
    {
      id: "two-boards",
      name: "Dos placas: ESP32 y Pi 5 por I²C",
      state: build(
        cat,
        [pi, esp],
        [
          ["bme688", pi],
          ["led", esp],
          ["button", esp],
        ],
        [[pi, esp, "i2c"]],
      ),
    },
  ];
}

/** Línea P, P1: one project for each part that has a chip form, used as the bare chip. */
export function chipProjects(cat: Catalog, modules: readonly string[]): ReferenceProject[] {
  const board = "esp32-s3-devkitc1";
  return modules.map((id) => ({ id: `chip-${id}`, name: `${id} como chip`, state: build(cat, [board], [[id, board, { form: "chip" }]]) }));
}

/** Línea P, P3: projects with the catalogue's newer parts, three at a time, each on a board. */
export const CATALOG_PROJECTS: readonly (readonly [string, readonly string[]])[] = [
  ["esp32-s3-devkitc1", ["ds18b20", "sht31", "acs712-5a"]],
  ["esp32-s3-devkitc1", ["hx711", "max6675", "ntc-10k"]],
  ["arduino-uno-r3", ["ads1115", "ds3231", "ina219"]],
  ["esp32-s3-devkitc1", ["joystick", "limit-switch", "mq-2"]],
  ["esp32-s3-devkitc1", ["rotary-encoder", "hall-a3144", "inmp441"]],
  ["nucleo-g474re", ["bh1750", "vl53l0x", "apds-9960", "ina226"]],
  ["arduino-uno-r3", ["tcrt5000", "pir-hc-sr501", "fsr-402", "soil-moisture"]],
  ["esp32-s3-devkitc1", ["drv8833", "max98357a"]],
  ["arduino-uno-r3", ["l298n", "solenoid-5v"]],
  ["arduino-uno-r3", ["drv8825", "fan-4wire", "water-pump-5v"]],
  ["esp32-s3-devkitc1", ["ili9341", "sn65hvd230", "neo-6m"]],
  ["esp32-s3-devkitc1", ["max7219", "max485", "tm1637"]],
  ["nucleo-g474re", ["rfm95w", "74hc595"]],
  ["esp32-s3-devkitc1", ["max30102", "tmc2209"]],
];
export function catalogProjects(cat: Catalog): ReferenceProject[] {
  return CATALOG_PROJECTS.map(([board, parts], i) => ({ id: `parts-${i + 1}`, name: parts.join(", "), state: build(cat, [board], parts.map((id) => [id, board])) }));
}
