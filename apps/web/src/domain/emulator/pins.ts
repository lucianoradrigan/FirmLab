import type { PinState } from "@firmlab/sim-core";
import type { I2cModelName } from "@firmlab/sim-core/sensors";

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
  readonly key: "boot" | "b1" | "d2" | "gpio2";
  readonly pin: string;
  /** Pin value while held, and when released. */
  readonly pressed: number;
  readonly released: number;
}

/** The buttons on each board: BOOT pulls GPIO 0 low; the Nucleo's blue B1 drives PC13 high. */
export const BOARD_INPUTS: Readonly<Record<string, readonly BoardInput[]>> = {
  "esp32-s3-devkitc1": [{ key: "boot", pin: "0", pressed: 0, released: 1 }],
  // Línea P: its BOOT button is one the circuit adds, on the same pin.
  "esp32-s3-wroom-1": [{ key: "boot", pin: "0", pressed: 0, released: 1 }],
  "nucleo-g474re": [{ key: "b1", pin: "PC13", pressed: 1, released: 0 }],
  // The Uno has no user button: UNO-04's push button from D2 to GND (the pull-up reads 1 released).
  "arduino-uno-r3": [{ key: "d2", pin: "PD2", pressed: 0, released: 1 }],
  // The Pis: a button from GPIO2 to GND, as in gpiozero's recipes (Button(2)); gpiozero's
  // Button pulls up by default, so it reads 0 pressed.
  "raspberry-pi-5": [{ key: "gpio2", pin: "GPIO2", pressed: 0, released: 1 }],
  "raspberry-pi-zero-2w": [{ key: "gpio2", pin: "GPIO2", pressed: 0, released: 1 }],
};

export interface BoardAnalogInput {
  /** i18n key under `analog` */
  readonly key: "a0" | "ch0" | "gpio1" | "gpio3";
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
  // ESPA-02 (C3.1): ADC1_CH0 on the DevKitC; on the IM-V2, the battery's divider.
  "esp32-s3-devkitc1": [{ key: "gpio1", pin: "1", max: 3.3, initial: 1.65 }],
  "esp32-s3-wroom-1": [{ key: "gpio1", pin: "1", max: 3.3, initial: 1.65 }],
  "im-v2": [{ key: "gpio3", pin: "3", max: 3.3, initial: 1.65 }],
  // RPI-22: the Pi has no ADC; a potentiometer on the MCP3008's CH0, 0 V to VREF (3.3 V).
  "raspberry-pi-5": [{ key: "ch0", pin: "CH0", max: 3.3, initial: 1.65 }],
  "raspberry-pi-zero-2w": [{ key: "ch0", pin: "CH0", max: 3.3, initial: 1.65 }],
};

export interface BoardI2cInput {
  /** i18n key under `i2c` */
  readonly key: "mpuAx" | "tmp102" | "bme688" | "bme688Low" | "bmi270" | "bmm350" | "fxl6408";
  readonly model: I2cModelName;
  readonly address: number;
  /** The model's value it sets (sim-core/sensors setI2cValues), in the part's units. */
  readonly value: "ax" | "celsius" | "mx" | "in7";
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly initial: number;
}

const MPU_AX: BoardI2cInput = { key: "mpuAx", model: "mpu6050", address: 0x68, value: "ax", min: -2, max: 2, step: 0.05, initial: 0 };
// RPI-23's TMP102 at 0x48; -40 °C to 125 °C is its specified range (TI SBOS397, front page).
const TMP102: BoardI2cInput = { key: "tmp102", model: "tmp102", address: 0x48, value: "celsius", min: -40, max: 125, step: 0.5, initial: 25 };
// RPI-BME (Etapa 16.4): the BME688 at 0x77 (SDO high), -40 °C to 85 °C its operating range.
const BME688: BoardI2cInput = { key: "bme688", model: "bme688", address: 0x77, value: "celsius", min: -40, max: 85, step: 0.5, initial: 22 };

// Etapa 17.5: the sensor board of the ESP32 SEN labs (sim-core/wasm WASM_SENSOR_BOARD), each chip
// at its block example's address, with the value its slider sets.
export const BME688_LOW: BoardI2cInput = { key: "bme688Low", model: "bme688", address: 0x76, value: "celsius", min: -40, max: 85, step: 0.5, initial: 22 };
export const BMI270_AX: BoardI2cInput = { key: "bmi270", model: "bmi270", address: 0x68, value: "ax", min: -2, max: 2, step: 0.05, initial: 0 };
export const BMM350_MX: BoardI2cInput = { key: "bmm350", model: "bmm350", address: 0x14, value: "mx", min: -100, max: 100, step: 1, initial: 20 };
export const FXL6408_IN7: BoardI2cInput = { key: "fxl6408", model: "fxl6408", address: 0x44, value: "in7", min: 0, max: 1, step: 1, initial: 1 };

/** I²C sensors on the board's bus (sim-core's models), with a slider each (Etapa 14.3 / 14.6). */
export const BOARD_I2C: Readonly<Record<string, readonly BoardI2cInput[]>> = {
  "arduino-uno-r3": [MPU_AX],
  // Etapa 27B: the BME688 at 0x76 on I2C1 of the NUCLEO (ST-25, STA-04), in the device server.
  "nucleo-g474re": [BME688_LOW],
  "raspberry-pi-5": [TMP102, MPU_AX, BME688],
  "raspberry-pi-zero-2w": [TMP102, MPU_AX, BME688],
};

/** Boards that run Python in this browser (Pyodide, Etapa 14.3): no compile step, no runner. */
export const PYTHON_BOARDS: ReadonlySet<string> = new Set(["raspberry-pi-5", "raspberry-pi-zero-2w"]);

/** Boards whose emulator runs in the browser (a Web Worker), not on the runner's server. */
export const IN_BROWSER: ReadonlySet<string> = new Set(["arduino-uno-r3", ...PYTHON_BOARDS]);

/** The emulator each board runs in (packs/boards/<id>: simulation.emulator.engine), by its name. */
export const BOARD_ENGINE: Readonly<Record<string, string>> = {
  "esp32-s3-devkitc1": "QEMU ESP32-S3",
  "esp32-s3-wroom-1": "QEMU ESP32-S3",
  "nucleo-g474re": "Renode",
  "arduino-uno-r3": "avr8js",
  "raspberry-pi-5": "Pyodide",
  "raspberry-pi-zero-2w": "Pyodide",
};

/** What the serial monitor appends to a typed line: the esp-labs monitor sends LF (monitor_eol). */
export const SERIAL_EOL: Readonly<Record<string, string>> = {
  "esp32-s3-devkitc1": "\n",
  "esp32-s3-wroom-1": "\n",
  "nucleo-g474re": "\r\n",
  // UNO-02 ends a command at '\n' (the Arduino IDE's "Newline").
  "arduino-uno-r3": "\n",
  // A line typed in the Pi's console reaches sys.stdin with its newline (RPI-25 reads lines).
  "raspberry-pi-5": "\n",
  "raspberry-pi-zero-2w": "\n",
};
