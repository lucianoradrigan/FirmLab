import type { Part, ProjectState } from "@/domain/integration";
import { COLEGIO_PROJECTS } from "./colegio/projects";
import { OBJECT_LABS } from "./object-labs";

// Etapa 26.5: the labs use the projects' engine. Each lab with an assembly declares it here as a
// project (boards, parts with their pins, links); the netlist, the diagram, the schematic and the
// parts list come from it as they do in Projects, and «Open as a project» copies it there.
// Sources: the object labs' parts (object-labs.ts), the Colegio projects' (colegio/projects.ts),
// the sensor labs' pins (lessons/sensors.ts, the blocks' board_pins.h: I²C on GPIO 8/9, SPI on
// 11/13/12 with CS 10). The multi-board guides carry theirs in features/integration/guides.ts.

const UNO = "arduino-uno-r3";
const ESP32 = "esp32-s3-devkitc1";

const single = (board: string, parts: readonly Omit<Part, "board">[]): ProjectState => ({
  boards: [board],
  links: [],
  increments: [],
  parts: parts.map((p) => ({ ...p, board, pins: { ...p.pins } })),
});

const i2c = (id: string, module: string, sda: string, scl: string, address?: number): Omit<Part, "board"> => ({
  id,
  module,
  pins: module === "bmi270" ? { SDx: sda, SCx: scl } : { SDA: sda, SCL: scl },
  ...(address !== undefined ? { address } : {}),
});

const SENSOR_LABS: Readonly<Record<string, ProjectState>> = {
  // A scan finds every device on the bus: two of the track's sensors, to see it shared.
  "SEN-01": single(ESP32, [i2c("bme688", "bme688", "8", "9", 0x77), i2c("bmi270", "bmi270", "8", "9", 0x68)]),
  "SEN-02": single(ESP32, [i2c("bme688", "bme688", "8", "9", 0x77)]),
  "SEN-03": single(ESP32, [i2c("bmi270", "bmi270", "8", "9", 0x68)]),
  "SEN-04": single(ESP32, [i2c("bmm350", "bmm350", "8", "9", 0x14)]),
  "SEN-05": single(ESP32, [i2c("fxl6408", "fxl6408", "8", "9", 0x44)]),
  "SEN-06": single(ESP32, [{ id: "microsd", module: "microsd-spi", pins: { DI: "11", DO: "13", CLK: "12", CS: "10" } }]),
};

const RPI = "raspberry-pi-5";

// Etapa 26.5: the first labs of other tracks, with the pins of their lessons.
const OTHER_LABS: Readonly<Record<string, ProjectState>> = {
  "02": single(ESP32, [{ id: "led", module: "led", pins: { ANODE: "4" }, options: { resistor: 330 } }]),
  "03": single(ESP32, [{ id: "tft", module: "st7789", pins: { SDA: "11", SCL: "12", CS: "10", DC: "9", RES: "8" } }]),
  "UNO-03": single(UNO, [{ id: "led", module: "led", pins: { ANODE: "PB1" }, options: { resistor: 220 } }]),
  "UNO-04": single(UNO, [{ id: "button", module: "button", pins: { OUT: "PD2" }, options: { pullup: "internal" } }]),
  "UNO-05": single(UNO, [{ id: "pot", module: "potentiometer", pins: { WIPER: "PC0" } }]),
  "RPI-21": single(RPI, [{ id: "led", module: "led", pins: { ANODE: "GPIO17" }, options: { resistor: 330 } }]),
  "RPI-BME": single(RPI, [i2c("bme688", "bme688", "GPIO2", "GPIO3", 0x77)]),
  // Etapa 27.4: the RFID track's reader (r1.ts) next to the course display (lab 03), and the Pi's
  // SPI ADC (rpi.ts), now that the catalogue has the RC522 and the MCP3008.
  R1: single(ESP32, [
    { id: "tft", module: "st7789", pins: { SDA: "11", SCL: "12", CS: "10", DC: "9", RES: "8" } },
    { id: "rc522", module: "rc522", pins: { SDA: "15", SCK: "16", MOSI: "17", MISO: "18", IRQ: "13", RST: "14" } },
  ]),
  "RPI-22": single(RPI, [{ id: "adc", module: "mcp3008", pins: { CLK: "GPIO11", DIN: "GPIO10", DOUT: "GPIO9", "CS/SHDN": "GPIO8" } }]),
};

const objectLab = (id: string): ProjectState | undefined => {
  const lab = OBJECT_LABS[id];
  return lab ? single(UNO, lab.parts.map((p) => ({ id: p.id, module: p.module, pins: p.pins }))) : undefined;
};

const colegioLab = (id: string): ProjectState | undefined => {
  const lab = COLEGIO_PROJECTS.find((p) => p.id === id);
  // The Colegio kit's LED resistor is 220 Ω (its materials list).
  return lab ? single(UNO, lab.parts.map((p) => ({ id: p.id, module: p.module, pins: p.pins, ...(p.module === "led" ? { options: { resistor: 220, ...(p.color ? { color: p.color } : {}) } } : {}) }))) : undefined;
};

/** The assembly of a lab, as a project's state; undefined: the lab has none declared yet. */
export function labAssembly(id: string): ProjectState | undefined {
  return SENSOR_LABS[id] ?? OTHER_LABS[id] ?? objectLab(id) ?? colegioLab(id);
}

/** Every lab with an assembly (for the tests and the docs). */
export const LAB_ASSEMBLY_IDS: readonly string[] = [...Object.keys(SENSOR_LABS), ...Object.keys(OTHER_LABS), ...Object.keys(OBJECT_LABS), ...COLEGIO_PROJECTS.map((p) => p.id)];

/**
 * The labs with a wiring table and no assembly yet (Etapa 26.5), checked by the tests so the list in
 * docs/proyectos.md stays true: Wi-Fi and IoT (the network is the connection), RFID, sound (I²S),
 * STM32, ESP-IDF and most of the Pi's (parts the catalogue does not have yet: the INMP441, the
 * MAX98357A; Etapa 27.4 added the RC522 and the MCP3008, with R1 and RPI-22), and the Uno's first
 * two (only the board). The systems labs SYS-01… (T2c) are plants the catalogue has no modules for, and the
 * module and power labs (Línea P) are bare chips: both have their schematics in content/lab-circuits.ts.
 */
export const LABS_WITHOUT_ASSEMBLY: readonly string[] = [
  "IOT-01", "IOT-02", "IOT-03", "IOT-04", "IOT-05", "IOT-06", "IOT-07", "IOT-08", "IOT-09", "IOT-10", "IOT-11", "BUS-01", "BUS-02",
  "S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8",
  "ST-21", "ST-22", "ST-23", "ST-24", "ST-25", "ST-26", "ST-27",
  "ESP-21", "ESP-22", "ESP-23", "ESP-24", "ESP-25",
  "RPI-23", "RPI-24", "RPI-25", "RPI-26", "RPI-27", "RPI-28", "RPI-GW",
  "UNO-01", "UNO-02", "UNO-06", "UNO-07",
  "OBJ-07",
  "SYS-01", "SYS-02", "SYS-03", "SYS-04", "SYS-05", "SYS-06", "SYS-07", "SYS-08", "SYS-09", "SYS-10", "SYS-11", "SYS-12", "SYS-13",
  "MOD-01", "MOD-02", "MOD-03", "MOD-04", "POT-01", "POT-02", "POT-03", "POT-04", "POT-05", "POT-06", "POT-07", "POT-08", "POT-09", "POT-10",
];
