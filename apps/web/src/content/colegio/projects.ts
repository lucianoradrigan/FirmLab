// Etapa 24.3: the ten Colegio projects and (línea T, T2b.10) the four extra ones, with the Arduino Uno only. This file holds what is not
// text: the parts and their pins (the same as each sketch's header, packs/firmware/arduino-uno-r3/
// labs/COL-xx), the materials, and what each guided step checks. The texts are in
// locales/<l>/colegio.json (projects.<id>); the teachers' material in docentes.json.
import type { BenchPart, StepCheck } from "@/features/colegio/bench/bench-logic";

import { COLEGIO_PARTS, COLEGIO_PROJECT_IDS, type ColegioProjectId, placeOf } from "./ids";

export { COLEGIO_PARTS, COLEGIO_PROJECT_IDS, type ColegioProjectId, placeOf };

/** Things on the materials list that are not parts of the catalogue. */
export const EXTRAS = ["uno", "breadboard", "jumpers", "r220", "r10k", "cardboard"] as const;
export type Extra = (typeof EXTRAS)[number];

export interface Material {
  /** A part of the catalogue (packs/components) or one of EXTRAS. */
  readonly item: string;
  readonly qty: number;
}

export interface ColegioProject {
  readonly id: ColegioProjectId;
  readonly parts: readonly BenchPart[];
  readonly materials: readonly Material[];
  /** One per guided step (its text is projects.<id>.guided[i]); null: the student ticks it. */
  readonly checks: readonly (StepCheck | null)[];
  /** Earlier projects whose ideas this one uses. */
  readonly builds: readonly ColegioProjectId[];
  /**
   * Etapa 28.1.2: how the bench starts, from easy to hard: "completo" (built: the student looks,
   * touches the parts and programs), "piezas" (the parts in place, the wires missing), "nada" (the
   * student builds it all). A teacher can change it (Para docentes).
   */
  readonly armado: Armado;
}

export const ARMADOS = ["completo", "piezas", "nada"] as const;
export type Armado = (typeof ARMADOS)[number];

const BASE: readonly Material[] = [
  { item: "uno", qty: 1 },
  { item: "breadboard", qty: 1 },
];

const SONAR: BenchPart = { id: "sonar", module: "hc-sr04", pins: { TRIG: "PB4", ECHO: "PB3" } };
const SERVO: BenchPart = { id: "servo", module: "servo", pins: { SIGNAL: "PB1" } };
const BUZZER: BenchPart = { id: "buzzer", module: "buzzer-passive", pins: { IN: "PB0" } };
const KNOB: BenchPart = { id: "knob", module: "potentiometer", pins: { WIPER: "PC0" } };
/** The motors' own energy (features/colegio/power.ts): it goes to no pin. */
const HOLDER: BenchPart = { id: "holder", module: "battery-3aa", pins: {} };
const KEYPAD: BenchPart = {
  id: "keypad",
  module: "keypad-4x4",
  pins: { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PC0", C2: "PC1", C3: "PC2", C4: "PC3" },
};

export const COLEGIO_PROJECTS: readonly ColegioProject[] = [
  {
    id: "COL-01",
    parts: [{ id: "led", module: "led", pins: { ANODE: "PB5" }, color: "red" }],
    materials: [...BASE, { item: "led", qty: 1 }, { item: "r220", qty: 1 }, { item: "jumpers", qty: 2 }],
    checks: [
      { kind: "serial", text: "Hola! Soy tu Arduino." },
      { kind: "pin", pin: "PB5", level: 1 },
      { kind: "serial", text: "LED apagado" },
      null,
    ],
    builds: [],
    armado: "completo",
  },
  {
    id: "COL-02",
    parts: [
      { id: "red", module: "led", pins: { ANODE: "PB4" }, color: "red" },
      { id: "yellow", module: "led", pins: { ANODE: "PB3" }, color: "yellow" },
      { id: "green", module: "led", pins: { ANODE: "PB2" }, color: "green" },
    ],
    materials: [...BASE, { item: "led", qty: 3 }, { item: "r220", qty: 3 }, { item: "jumpers", qty: 4 }],
    checks: [
      { kind: "serial", text: "semaforo: ROJO" },
      { kind: "pin", pin: "PB2", level: 1 },
      { kind: "serial", text: "semaforo: AMARILLO" },
      null,
    ],
    builds: ["COL-01"],
    armado: "completo",
  },
  {
    id: "COL-03",
    parts: [
      { id: "button", module: "button", pins: { OUT: "PD2" } },
      { id: "led", module: "led", pins: { ANODE: "PB5" }, color: "green" },
    ],
    materials: [...BASE, { item: "button", qty: 1 }, { item: "led", qty: 1 }, { item: "r220", qty: 1 }, { item: "jumpers", qty: 4 }],
    checks: [
      { kind: "serial", text: "Aprieta el boton" },
      { kind: "serial", text: "boton apretado 1 veces - LED encendido" },
      { kind: "serial", text: "boton apretado 2 veces - LED apagado" },
      null,
    ],
    builds: ["COL-01"],
    armado: "piezas",
  },
  {
    id: "COL-04",
    parts: [
      { id: "knob", module: "potentiometer", pins: { WIPER: "PC0" } },
      { id: "led", module: "led", pins: { ANODE: "PB1" }, color: "yellow" },
    ],
    materials: [...BASE, { item: "potentiometer", qty: 1 }, { item: "led", qty: 1 }, { item: "r220", qty: 1 }, { item: "jumpers", qty: 5 }],
    checks: [
      { kind: "serial", text: "perilla:" },
      { kind: "brightness", pin: "PB1", min: 0.9, max: 1 },
      { kind: "brightness", pin: "PB1", min: 0.01, max: 0.15 },
      null,
    ],
    builds: ["COL-01"],
    armado: "piezas",
  },
  {
    id: "COL-05",
    parts: [
      { id: "ldr", module: "ldr", pins: { DIVIDER: "PC0" } },
      { id: "led", module: "led", pins: { ANODE: "PB5" }, color: "yellow" },
    ],
    materials: [...BASE, { item: "ldr", qty: 1 }, { item: "r10k", qty: 1 }, { item: "led", qty: 1 }, { item: "r220", qty: 1 }, { item: "jumpers", qty: 4 }],
    checks: [
      { kind: "serial", text: "hay luz: LED apagado" },
      { kind: "serial", text: "oscuro: LED encendido" },
      null,
    ],
    builds: ["COL-04"],
    armado: "nada",
  },
  {
    id: "COL-06",
    parts: [BUZZER],
    materials: [...BASE, { item: "buzzer-passive", qty: 1 }, { item: "jumpers", qty: 2 }],
    checks: [
      { kind: "serial", text: "nota: 262 Hz" },
      { kind: "tone", pin: "PB0", min: 380, max: 405 },
      { kind: "serial", text: "silencio" },
      null,
    ],
    builds: ["COL-02"],
    armado: "nada",
  },
  {
    id: "COL-07",
    parts: [SERVO],
    materials: [...BASE, { item: "servo", qty: 1 }, { item: "jumpers", qty: 3 }],
    checks: [
      { kind: "serial", text: "brazo: 0 grados" },
      { kind: "servo", pin: "PB1", min: 170, max: 180 },
      { kind: "serial", text: "brazo: 90 grados" },
      null,
    ],
    builds: ["COL-02"],
    armado: "nada",
  },
  {
    id: "COL-08",
    parts: [SONAR],
    materials: [...BASE, { item: "hc-sr04", qty: 1 }, { item: "jumpers", qty: 4 }],
    checks: [
      { kind: "serial", text: "distancia:" },
      { kind: "serial", text: "MUY CERCA!" },
      null,
    ],
    builds: ["COL-04"],
    armado: "nada",
  },
  {
    id: "COL-09",
    parts: [KEYPAD, BUZZER],
    materials: [...BASE, { item: "keypad-4x4", qty: 1 }, { item: "buzzer-passive", qty: 1 }, { item: "jumpers", qty: 10 }],
    checks: [
      { kind: "serial", text: "alarma: ACTIVADA" },
      { kind: "serial", text: "clave incorrecta" },
      { kind: "serial", text: "clave correcta" },
      null,
    ],
    builds: ["COL-03", "COL-06"],
    armado: "nada",
  },
  {
    id: "COL-10",
    parts: [SONAR, SERVO],
    materials: [...BASE, { item: "hc-sr04", qty: 1 }, { item: "servo", qty: 1 }, { item: "jumpers", qty: 7 }, { item: "cardboard", qty: 1 }],
    checks: [
      { kind: "serial", text: "barrera lista: cerrada" },
      { kind: "serial", text: "barrera: ABIERTA" },
      { kind: "serial", text: "barrera: CERRADA" },
      null,
    ],
    builds: ["COL-07", "COL-08"],
    armado: "nada",
  },
  {
    id: "COL-11",
    parts: [{ id: "lamp", module: "led-rgb", pins: { R: "PB1", G: "PB2", B: "PB3" } }, KNOB],
    materials: [...BASE, { item: "led-rgb", qty: 1 }, { item: "r220", qty: 3 }, { item: "potentiometer", qty: 1 }, { item: "jumpers", qty: 8 }],
    checks: [
      { kind: "serial", text: "Lampara lista" },
      { kind: "brightness", pin: "PB1", min: 0.95, max: 1 },
      { kind: "brightness", pin: "PB3", min: 0.95, max: 1 },
      null,
    ],
    builds: ["COL-04"],
    armado: "piezas",
  },
  {
    id: "COL-12",
    parts: [
      { id: "strip", module: "ws2812b-strip", pins: { DIN: "PD6" } },
      { id: "button", module: "button", pins: { OUT: "PD2" } },
    ],
    materials: [...BASE, { item: "ws2812b-strip", qty: 1 }, { item: "button", qty: 1 }, { item: "jumpers", qty: 6 }],
    checks: [
      { kind: "serial", text: "dibujo: arcoiris" },
      { kind: "serial", text: "dibujo: punto" },
      { kind: "serial", text: "dibujo: apagada" },
      null,
    ],
    builds: ["COL-03"],
    armado: "piezas",
  },
  {
    id: "COL-13",
    parts: [HOLDER, { id: "fan", module: "dc-motor", pins: { AIN1: "PD4", AIN2: "PD3", PWMA: "PD5", STBY: "PD2" } }, KNOB],
    materials: [...BASE, { item: "dc-motor", qty: 1 }, { item: "battery-3aa", qty: 1 }, { item: "potentiometer", qty: 1 }, { item: "jumpers", qty: 10 }, { item: "cardboard", qty: 1 }],
    checks: [
      { kind: "serial", text: "Ventilador listo" },
      { kind: "serial", text: "ventilador: apagado" },
      { kind: "serial", text: "ventilador: 100 %" },
      null,
    ],
    builds: ["COL-04"],
    armado: "nada",
  },
  {
    id: "COL-14",
    parts: [
      HOLDER,
      { id: "door", module: "stepper-28byj48", pins: { IN1: "PB0", IN2: "PB1", IN3: "PB2", IN4: "PB3" } },
      { id: "sonar", module: "hc-sr04", pins: { TRIG: "PB4", ECHO: "PD7" } },
    ],
    materials: [...BASE, { item: "stepper-28byj48", qty: 1 }, { item: "battery-3aa", qty: 1 }, { item: "hc-sr04", qty: 1 }, { item: "jumpers", qty: 10 }, { item: "cardboard", qty: 1 }],
    checks: [
      { kind: "serial", text: "puerta: CERRADA" },
      { kind: "serial", text: "puerta: ABIERTA" },
      { kind: "serial", text: "puerta: cerrando" },
      null,
    ],
    builds: ["COL-08"],
    armado: "nada",
  },
];

/** The ten, and the extra ones: the two lists of every page. */
export const COLEGIO_MAIN: readonly ColegioProject[] = COLEGIO_PROJECTS.filter((p) => !placeOf(p.id).extra);
export const COLEGIO_EXTRA: readonly ColegioProject[] = COLEGIO_PROJECTS.filter((p) => placeOf(p.id).extra);

export const colegioProject = (id: string | undefined): ColegioProject | undefined => COLEGIO_PROJECTS.find((p) => p.id === id);

// The code of each project and of its challenge's solution (the teachers' pages), as text, and the
// compiled .hex that runs it without a compiler (Lite).
const CODE = import.meta.glob<string>("../../../../../packs/firmware/arduino-uno-r3/labs/COL-*/src/main.cpp", { query: "?raw", import: "default" });
const SOLUTION = import.meta.glob<string>("../../../../../packs/firmware/arduino-uno-r3/labs/COL-*/solucion/main.cpp", { query: "?raw", import: "default" });
const HEX = import.meta.glob<string>("../../../../../packages/sim-core/fixtures/uno/COL-*.hex", { query: "?url", import: "default", eager: true });

const byId = <T,>(files: Readonly<Record<string, T>>, id: string): T | undefined => {
  const key = Object.keys(files).find((k) => k.includes(`/${id}/`) || k.endsWith(`/${id}.hex`));
  return key ? files[key] : undefined;
};

export const loadProjectCode = (id: string): Promise<string> | null => byId(CODE, id)?.() ?? null;
export const loadSolutionCode = (id: string): Promise<string> | null => byId(SOLUTION, id)?.() ?? null;
export const projectHex = (id: string): string | undefined => byId(HEX, id);

/** The Colegio part pages: the parts the projects use, and the project that shows each one first. */

export function projectsUsing(module: string): ColegioProjectId[] {
  return COLEGIO_PROJECTS.filter((p) => p.parts.some((part) => part.module === module) || p.materials.some((m) => m.item === module)).map((p) => p.id);
}

// Línea T, T2c.3: COL-13 with the course's LiPo kit: the same circuit with another supply, and a
// program that limits the PWM to what the motor takes. One compiled program for each pack.
export const LIPO_PROJECT = "COL-13";
export type LipoCells = 1 | 2 | 3;
export const LIPO_CELLS: readonly LipoCells[] = [3, 2, 1];
const LIPO_CODE = import.meta.glob<string>("../../../../../packs/firmware/arduino-uno-r3/labs/COL-*/lipo/main.cpp", { query: "?raw", import: "default" });
const LIPO_HEX = import.meta.glob<string>("../../../../../packages/sim-core/fixtures/uno/lipo/COL-*.hex", { query: "?url", import: "default", eager: true });

/** The variant's program for a pack: its CELDAS line says how many cells. */
export const lipoCode = (source: string, cells: LipoCells): string => source.replace(/const int CELDAS = \d;/, `const int CELDAS = ${cells};`);
export const loadLipoCode = async (): Promise<string> => (await byId(LIPO_CODE, LIPO_PROJECT)?.()) ?? "";
export const lipoHex = (cells: LipoCells): string | undefined => byId(LIPO_HEX, `${LIPO_PROJECT}-${cells}S`);
