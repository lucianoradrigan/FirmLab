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
