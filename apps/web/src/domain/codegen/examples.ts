import type { Framework } from "@firmlab/pack-schema/variants";
import type { Part, ProjectState } from "../integration";
import { withSensorNetwork } from "../iot-presets";

// Etapa 20.4: example projects for the generator's tests and for the build check in Docker
// (tools/codegen/build-examples.sh): one per board family, and the ready-made «Sensor network».
// Etapa 22: and one per Arduino core the generator can pick instead (`frameworks`).

const part = (id: string, module: string, board: string, pins: Record<string, string>, address?: number): Part => ({
  id,
  module,
  board,
  pins,
  ...(address !== undefined ? { address } : {}),
});

const single = (board: string, parts: Part[]): ProjectState => ({ boards: [board], links: [], increments: [], parts });

const actuators = (board: string, stepper: Record<string, string>, servo: string, rgb: Record<string, string>): Part[] => [
  part("p1", "stepper-28byj48", board, stepper),
  part("p2", "servo-continuous", board, { SIGNAL: servo }),
  part("p3", "led-rgb", board, rgb),
  part("p4", "battery-3aa", board, {}),
];

const PIEZAS_ESP32: Part[] = [
  part("p1", "servo", "esp32-s3-devkitc1", { SIGNAL: "18" }),
  part("p2", "dc-motor", "esp32-s3-devkitc1", { AIN1: "10", AIN2: "11", PWMA: "12", STBY: "13" }),
  part("p3", "relay", "esp32-s3-devkitc1", { IN: "16" }),
  part("p4", "buzzer-passive", "esp32-s3-devkitc1", { IN: "7" }),
  { ...part("p5", "ws2812b-strip", "esp32-s3-devkitc1", { DIN: "15" }), options: { levelShifter: true } },
  { ...part("p6", "hc-sr04", "esp32-s3-devkitc1", { TRIG: "5", ECHO: "6" }), options: { divider: true } },
  part("p7", "ldr", "esp32-s3-devkitc1", { DIVIDER: "1" }),
  part("p8", "keypad-4x4", "esp32-s3-devkitc1", { R1: "38", R2: "39", R3: "40", R4: "41", C1: "14", C2: "17", C3: "21", C4: "47" }),
];

const PIEZAS_NUCLEO: Part[] = [
  part("p1", "servo", "nucleo-g474re", { SIGNAL: "PC7" }),
  part("p2", "dc-motor", "nucleo-g474re", { AIN1: "PB5", AIN2: "PB3", PWMA: "PA6", STBY: "PA10" }),
  { ...part("p3", "ws2812b-strip", "nucleo-g474re", { DIN: "PB10" }), options: { levelShifter: true } },
  { ...part("p4", "hc-sr04", "nucleo-g474re", { TRIG: "PA8", ECHO: "PA7" }), options: { divider: true } },
  part("p5", "buzzer-passive", "nucleo-g474re", { IN: "PA9" }),
  part("p6", "keypad-4x4", "nucleo-g474re", { R1: "PB6", R2: "PC4", R3: "PC5", R4: "PB0", C1: "PA0", C2: "PA1", C3: "PA4", C4: "PC1" }),
];

export const EXAMPLES: Readonly<
  Record<string, { readonly name: string; readonly state: ProjectState; readonly frameworks?: Readonly<Record<string, Framework>> }>
> = {
  esp32: {
    name: "Estación ESP32",
    state: single("esp32-s3-devkitc1", [
      part("p1", "led", "esp32-s3-devkitc1", { ANODE: "4" }),
      part("p2", "button", "esp32-s3-devkitc1", { OUT: "5" }),
      part("p3", "potentiometer", "esp32-s3-devkitc1", { WIPER: "6" }),
      part("p4", "bme688", "esp32-s3-devkitc1", { SDA: "8", SCL: "9" }, 0x77),
      part("p5", "bmi270", "esp32-s3-devkitc1", { SDx: "8", SCx: "9" }, 0x68),
    ]),
  },
  imv2: {
    name: "IM-V2 ambiente",
    state: single("im-v2", [part("p1", "bme688", "im-v2", { SDA: "GPIO42", SCL: "GPIO2" }, 0x76), part("p2", "bmm350", "im-v2", { SDA: "GPIO42", SCL: "GPIO2" }, 0x14)]),
  },
  uno: {
    name: "Uno sensores",
    state: single("arduino-uno-r3", [
      part("p1", "led", "arduino-uno-r3", { ANODE: "PB5" }),
      part("p2", "button", "arduino-uno-r3", { OUT: "PD2" }),
      part("p3", "potentiometer", "arduino-uno-r3", { WIPER: "PC0" }),
      part("p4", "bme688", "arduino-uno-r3", { SDA: "PC4", SCL: "PC5" }, 0x77),
    ]),
  },
  nucleo: {
    name: "NUCLEO tablero",
    state: single("nucleo-g474re", [
      part("p1", "led", "nucleo-g474re", { ANODE: "PA5" }),
      part("p2", "potentiometer", "nucleo-g474re", { WIPER: "PA0" }),
      part("p3", "bme688", "nucleo-g474re", { SDA: "PB9", SCL: "PB8" }, 0x77),
      part("p4", "mpu6050", "nucleo-g474re", { SDA: "PB9", SCL: "PB8" }, 0x68),
    ]),
  },
  pi: {
    name: "Pi semáforo",
    state: single("raspberry-pi-5", [
      part("p1", "led", "raspberry-pi-5", { ANODE: "GPIO17" }),
      part("p2", "button", "raspberry-pi-5", { OUT: "GPIO27" }),
      part("p3", "bme688", "raspberry-pi-5", { SDA: "GPIO2", SCL: "GPIO3" }, 0x77),
    ]),
  },
  "esp32-arduino": {
    name: "Estación ESP32 en Arduino",
    frameworks: { "esp32-s3-devkitc1": "esp32-arduino" },
    state: single("esp32-s3-devkitc1", [
      part("p1", "led", "esp32-s3-devkitc1", { ANODE: "4" }),
      part("p2", "button", "esp32-s3-devkitc1", { OUT: "5" }),
      part("p3", "potentiometer", "esp32-s3-devkitc1", { WIPER: "6" }),
      part("p4", "bme688", "esp32-s3-devkitc1", { SDA: "8", SCL: "9" }, 0x77),
    ]),
  },
  "imv2-arduino": {
    name: "IM-V2 en Arduino",
    frameworks: { "im-v2": "esp32-arduino" },
    state: single("im-v2", [part("p1", "bme688", "im-v2", { SDA: "GPIO42", SCL: "GPIO2" }, 0x76)]),
  },
  "nucleo-arduino": {
    name: "NUCLEO en STM32duino",
    frameworks: { "nucleo-g474re": "stm32-arduino" },
    state: single("nucleo-g474re", [
      part("p1", "led", "nucleo-g474re", { ANODE: "PA5" }),
      part("p2", "potentiometer", "nucleo-g474re", { WIPER: "PA0" }),
      part("p3", "bme688", "nucleo-g474re", { SDA: "PB9", SCL: "PB8" }, 0x77),
    ]),
  },
  // Etapa 23.4: the parts with code of their own, on each family.
  "piezas-uno": {
    name: "Piezas en el Uno",
    state: single("arduino-uno-r3", [
      part("p1", "servo", "arduino-uno-r3", { SIGNAL: "PB1" }),
      part("p2", "hc-sr04", "arduino-uno-r3", { TRIG: "PB4", ECHO: "PB3" }),
      part("p3", "ws2812b-strip", "arduino-uno-r3", { DIN: "PD6" }),
      part("p4", "dc-motor", "arduino-uno-r3", { AIN1: "PD4", AIN2: "PD3", PWMA: "PD5", STBY: "PD2" }),
      part("p5", "buzzer-passive", "arduino-uno-r3", { IN: "PB0" }),
      part("p6", "relay", "arduino-uno-r3", { IN: "PD7" }),
    ]),
  },
  // Línea T, T2b.9: the stepper, the continuous servo and the RGB LED, on each family.
  "actuadores-uno": {
    name: "Actuadores en el Uno",
    state: single("arduino-uno-r3", actuators("arduino-uno-r3", { IN1: "PB0", IN2: "PB4", IN3: "PD7", IN4: "PB5" }, "PD3", { R: "PB1", G: "PB2", B: "PB3" })),
  },
  "actuadores-esp32": {
    name: "Actuadores en la ESP32",
    state: single("esp32-s3-devkitc1", actuators("esp32-s3-devkitc1", { IN1: "10", IN2: "11", IN3: "12", IN4: "13" }, "18", { R: "4", G: "5", B: "6" })),
  },
  "actuadores-esp32-arduino": {
    name: "Actuadores en la ESP32 con Arduino",
    frameworks: { "esp32-s3-devkitc1": "esp32-arduino" },
    state: single("esp32-s3-devkitc1", actuators("esp32-s3-devkitc1", { IN1: "10", IN2: "11", IN3: "12", IN4: "13" }, "18", { R: "4", G: "5", B: "6" })),
  },
  "actuadores-nucleo": {
    name: "Actuadores en la NUCLEO",
    state: single("nucleo-g474re", actuators("nucleo-g474re", { IN1: "PA9", IN2: "PC4", IN3: "PC5", IN4: "PA7" }, "PA8", { R: "PC7", G: "PB6", B: "PB4" })),
  },
  "actuadores-nucleo-arduino": {
    name: "Actuadores en la NUCLEO con STM32duino",
    frameworks: { "nucleo-g474re": "stm32-arduino" },
    state: single("nucleo-g474re", actuators("nucleo-g474re", { IN1: "PA9", IN2: "PC4", IN3: "PC5", IN4: "PA7" }, "PA8", { R: "PC7", G: "PB6", B: "PB4" })),
  },
  "actuadores-pi": {
    name: "Actuadores en la Pi",
    state: single("raspberry-pi-5", actuators("raspberry-pi-5", { IN1: "GPIO17", IN2: "GPIO27", IN3: "GPIO22", IN4: "GPIO23" }, "GPIO18", { R: "GPIO5", G: "GPIO6", B: "GPIO13" })),
  },
  "teclado-uno": {
    name: "Teclado en el Uno",
    state: single("arduino-uno-r3", [
      part("p1", "keypad-4x4", "arduino-uno-r3", { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PC0", C2: "PC1", C3: "PC2", C4: "PC3" }),
      part("p2", "buzzer-active", "arduino-uno-r3", { IN: "PB0" }),
    ]),
  },
  "piezas-esp32": {
    name: "Piezas en la ESP32",
    state: single("esp32-s3-devkitc1", PIEZAS_ESP32),
  },
  "piezas-esp32-arduino": {
    name: "Piezas en la ESP32 con Arduino",
    frameworks: { "esp32-s3-devkitc1": "esp32-arduino" },
    state: single("esp32-s3-devkitc1", PIEZAS_ESP32),
  },
  "piezas-nucleo": {
    name: "Piezas en la NUCLEO",
    state: single("nucleo-g474re", PIEZAS_NUCLEO),
  },
  "piezas-nucleo-arduino": {
    name: "Piezas en la NUCLEO con STM32duino",
    frameworks: { "nucleo-g474re": "stm32-arduino" },
    state: single("nucleo-g474re", PIEZAS_NUCLEO),
  },
  "piezas-pi": {
    name: "Piezas en la Pi",
    state: single("raspberry-pi-5", [
      part("p1", "servo", "raspberry-pi-5", { SIGNAL: "GPIO18" }),
      part("p2", "dc-motor", "raspberry-pi-5", { AIN1: "GPIO23", AIN2: "GPIO24", PWMA: "GPIO12", STBY: "GPIO25" }),
      part("p3", "buzzer-passive", "raspberry-pi-5", { IN: "GPIO17" }),
      { ...part("p4", "hc-sr04", "raspberry-pi-5", { TRIG: "GPIO5", ECHO: "GPIO6" }), options: { divider: true } },
      part("p5", "keypad-4x4", "raspberry-pi-5", { R1: "GPIO16", R2: "GPIO20", R3: "GPIO21", R4: "GPIO26", C1: "GPIO19", C2: "GPIO13", C3: "GPIO22", C4: "GPIO4" }),
      part("p6", "ws2812b-strip", "raspberry-pi-5", { DIN: "GPIO10" }),
    ]),
  },
  "sensor-network": {
    name: "Red de sensores",
    state: withSensorNetwork({
      boards: ["esp32-s3-devkitc1", "raspberry-pi-5"],
      links: [{ from: "esp32-s3-devkitc1", to: "raspberry-pi-5", bus: "wifi-mqtt" }],
      increments: [],
      parts: [part("p1", "bme688", "esp32-s3-devkitc1", { SDA: "8", SCL: "9" }, 0x77)],
    }),
  },
};
