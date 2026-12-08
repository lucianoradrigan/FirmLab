import type { PinState } from "@embedded-ia/sim-core";

// How the emulated board looks from outside: the pins its firmware drives and the buttons the
// student can press. Pin names are the board packs' (packs/boards/<id>/board.json): GPIO numbers
// on the ESP32-S3 DevKitC, port names on the NUCLEO-G474RE.

/** 0..1: how lit an LED on this pin would look (PWM duty, logic level, or the colour's peak). */
export function brightness(state: PinState): number {
  switch (state.kind) {
    case "digital":
      return state.level;
    case "pwm":
      return state.duty;
    case "analog":
      return Math.min(Math.max(state.volts / 3.3, 0), 1);
    case "rgb":
      return Math.max(state.r, state.g, state.b) / 255;
  }
}

/** GPIO numbers in numeric order, then port pins (PA0, PA5, PB3…) in name order. */
export function comparePins(a: string, b: string): number {
  const na = /^\d+$/.test(a) ? Number(a) : Number.NaN;
  const nb = /^\d+$/.test(b) ? Number(b) : Number.NaN;
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  if (!Number.isNaN(na)) return -1;
  if (!Number.isNaN(nb)) return 1;
  return a.localeCompare(b, "en", { numeric: true });
}

export interface BoardInput {
  /** i18n key under `inputs` */
  readonly key: "boot" | "b1" | "d2";
  readonly pin: string;
  /** Pin value while held, and when released. */
  readonly pressed: number;
  readonly released: number;
}

/** The buttons on each board: BOOT pulls GPIO 0 low; the Nucleo's blue B1 drives PC13 high. */
export const BOARD_INPUTS: Readonly<Record<string, readonly BoardInput[]>> = {
  "esp32-s3-devkitc1": [{ key: "boot", pin: "0", pressed: 0, released: 1 }],
  "nucleo-g474re": [{ key: "b1", pin: "PC13", pressed: 1, released: 0 }],
  // The Uno has no user button: UNO-04's push button from D2 to GND (the pull-up reads 1 released).
  "arduino-uno-r3": [{ key: "d2", pin: "PD2", pressed: 0, released: 1 }],
};

export interface BoardAnalogInput {
  /** i18n key under `analog` */
  readonly key: "a0";
  readonly pin: string;
  /** Volts at the slider's ends, and where it starts. */
  readonly max: number;
  readonly initial: number;
}

/** Voltages the reader sets from the board's side: UNO-05's potentiometer on A0. */
export const BOARD_ANALOG: Readonly<Record<string, readonly BoardAnalogInput[]>> = {
  "arduino-uno-r3": [{ key: "a0", pin: "PC0", max: 5, initial: 2.5 }],
  // ST-22: a potentiometer on A0 (PA0, ADC1_IN1), 0–3.3 V (Renode's ADC, Etapa 11.3).
  "nucleo-g474re": [{ key: "a0", pin: "PA0", max: 3.3, initial: 1.65 }],
};

/** Boards whose emulator runs in the browser (a Web Worker), not on the runner's server. */
export const IN_BROWSER: ReadonlySet<string> = new Set(["arduino-uno-r3"]);

/** The emulator each board runs in (packs/boards/<id>: simulation.emulator.engine), by its name. */
export const BOARD_ENGINE: Readonly<Record<string, string>> = {
  "esp32-s3-devkitc1": "QEMU ESP32-S3",
  "nucleo-g474re": "Renode",
  "arduino-uno-r3": "avr8js",
};

/** What the serial monitor appends to a typed line: the esp-labs monitor sends LF (monitor_eol). */
export const SERIAL_EOL: Readonly<Record<string, string>> = {
  "esp32-s3-devkitc1": "\n",
  "nucleo-g474re": "\r\n",
  // UNO-02 ends a command at '\n' (the Arduino IDE's "Newline").
  "arduino-uno-r3": "\n",
};
