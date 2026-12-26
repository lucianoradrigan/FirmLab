// Etapa 23.3: where each part goes on each board of the part pages (Uno, DevKitC, IM-V2, NUCLEO,
// Pi). The parts of Etapa 23 use their examples' pins (packs/firmware/parts/README.md and each
// example's header); any other part gets the first free pins that fit its signals, as the
// project's wiring would. Pin names are the board packs' (and the engines').
import type { ModulePack } from "@firmlab/pack-schema/module";
import type { McuPack } from "@firmlab/pack-schema/mcu";
import catalogPins from "../../../../../packs/firmware/parts/pins.json";
import type { Board } from "@/domain/board";
import { pinFits, usablePins } from "@/domain/project-wiring";

/** The five boards of a part's page, in this order. */
export const PAGE_BOARDS = ["arduino-uno-r3", "esp32-s3-devkitc1", "im-v2", "nucleo-g474re", "raspberry-pi-5"] as const;

// The NUCLEO's Arduino connector: D2 PA10, D3 PB3, D4 PB5, D5 PB4, D6 PB10, D7 PA8, D8 PA9, D9 PC7,
// D11 PA7, D12 PA6; A0 PA0, A1 PA1, A2 PA4, A3 PB0 (UM2505, the board's user manual).
const LESSON_PINS: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>> = {
  "arduino-uno-r3": {
    servo: { SIGNAL: "PB1" },
    "dc-motor": { AIN1: "PD4", AIN2: "PD3", PWMA: "PD5", STBY: "PD2" },
    "stepper-28byj48": { IN1: "PB0", IN2: "PB1", IN3: "PB2", IN4: "PB3" },
    "servo-continuous": { SIGNAL: "PB1" },
    "led-rgb": { R: "PB1", G: "PB2", B: "PB3" },
    relay: { IN: "PD7" },
    "buzzer-active": { IN: "PB0" },
    "buzzer-passive": { IN: "PB0" },
    "ws2812b-strip": { DIN: "PD6" },
    "hc-sr04": { TRIG: "PB4", ECHO: "PB3" },
    ldr: { DIVIDER: "PC0" },
    "keypad-4x4": { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PC0", C2: "PC1", C3: "PC2", C4: "PC3" },
  },
  "esp32-s3-devkitc1": {
    servo: { SIGNAL: "18" },
    "dc-motor": { AIN1: "10", AIN2: "11", PWMA: "12", STBY: "13" },
    "stepper-28byj48": { IN1: "4", IN2: "5", IN3: "6", IN4: "7" },
    "servo-continuous": { SIGNAL: "18" },
    "led-rgb": { R: "4", G: "5", B: "6" },
    relay: { IN: "16" },
    "buzzer-active": { IN: "7" },
    "buzzer-passive": { IN: "7" },
    "ws2812b-strip": { DIN: "15" },
    "hc-sr04": { TRIG: "5", ECHO: "6" },
    ldr: { DIVIDER: "1" },
    "keypad-4x4": { R1: "38", R2: "39", R3: "40", R4: "41", C1: "14", C2: "17", C3: "21", C4: "47" },
  },
  "nucleo-g474re": {
    servo: { SIGNAL: "PC7" },
    "dc-motor": { AIN1: "PB5", AIN2: "PB3", PWMA: "PB4", STBY: "PA10" },
    "stepper-28byj48": { IN1: "PA9", IN2: "PC7", IN3: "PB6", IN4: "PA7" },
    "servo-continuous": { SIGNAL: "PC7" },
    "led-rgb": { R: "PC7", G: "PB6", B: "PB4" },
    relay: { IN: "PA8" },
    "buzzer-active": { IN: "PA9" },
    "buzzer-passive": { IN: "PA9" },
    "ws2812b-strip": { DIN: "PB10" },
    "hc-sr04": { TRIG: "PA6", ECHO: "PA7" },
    ldr: { DIVIDER: "PA0" },
    "keypad-4x4": { R1: "PA10", R2: "PB3", R3: "PB5", R4: "PB4", C1: "PA0", C2: "PA1", C3: "PA4", C4: "PB0" },
  },
  "raspberry-pi-5": {
    servo: { SIGNAL: "GPIO18" },
    "dc-motor": { AIN1: "GPIO23", AIN2: "GPIO24", PWMA: "GPIO12", STBY: "GPIO25" },
    "stepper-28byj48": { IN1: "GPIO17", IN2: "GPIO18", IN3: "GPIO27", IN4: "GPIO22" },
    "servo-continuous": { SIGNAL: "GPIO18" },
    "led-rgb": { R: "GPIO17", G: "GPIO27", B: "GPIO22" },
    relay: { IN: "GPIO27" },
    "buzzer-active": { IN: "GPIO17" },
    "buzzer-passive": { IN: "GPIO17" },
    "hc-sr04": { TRIG: "GPIO5", ECHO: "GPIO6" },
    // The Pi has no ADC: the divider goes to the MCP3008's channel 0, on SPI0.
    ldr: { DIVIDER: "CH0" },
    "keypad-4x4": { R1: "GPIO16", R2: "GPIO20", R3: "GPIO21", R4: "GPIO26", C1: "GPIO19", C2: "GPIO13", C3: "GPIO22", C4: "GPIO4" },
  },
};

type PinTable = Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>>;
/**
 * Línea P, P2: the catalogue's other parts have their examples' pins in packs/firmware/parts/pins.json,
 * next to the examples (a test compares them with the code).
 */
export const PART_PINS: PinTable = Object.fromEntries(
  Object.entries(LESSON_PINS).map(([board, parts]) => [board, { ...parts, ...(catalogPins as PinTable)[board] }]),
);

/** Why a part has no pins on a board (shown instead of the table). */
export type NoFit = "onboard" | "pins" | "none";

export interface Connection {
  readonly pins: Readonly<Record<string, string>> | null;
  /** When `pins` is null: the board already has it, too few pins, or no way to drive it. */
  readonly why?: NoFit;
}

/**
 * The pins of a part on a board: its example's when there is one; the board's own part when it
 * carries it (IM-V2's relay); else the first usable pins that fit each signal, each pin once.
 */
export function connectionOf(module: ModulePack, board: Board, mcu: McuPack | undefined): Connection {
  const known = PART_PINS[board.id]?.[module.id];
  if (known) return { pins: known };
  if (module.onboard?.some((o) => o.board === board.id)) return { pins: null, why: "onboard" };
  if (module.id === "ws2812b-strip" && board.id.startsWith("raspberry-pi")) return { pins: null, why: "none" };
  const taken = new Set<string>();
  const pins: Record<string, string> = {};
  // Strapping and USB pins (class "avoid") only when nothing else fits.
  const usable = usablePins(board).filter((p) => p !== "NC" && !/^(N?RST|RESET|NRST)$/.test(p) && !/^GPIO4[34]$|^4[34]$/.test(p));
  for (const signal of module.signals) {
    const pin = usable.find((p) => !taken.has(p) && pinFits(board, mcu, p, signal.needs) === "yes");
    if (!pin) return { pins: null, why: "pins" };
    taken.add(pin);
    pins[signal.name] = pin;
  }
  return { pins };
}
