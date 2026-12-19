// Etapa 27.0: what is wired to each emulated board, for the device server. The sensor board of the
// SEN labs is the same one the WebAssembly engine puts on its bus (wasm/worker.ts uses this list).

import type { I2cModelName } from "../sensors/catalog.ts";
import type { DeviceBoard } from "./host.ts";

/**
 * The sensor board the SEN labs wire (the blocks' examples, board_pins.h): each chip at its
 * example's address, so a scan finds them and each driver finds its own. Etapa 21.5: the IM-V2's
 * BMA530 at 0x18 too (its ID only), since a scan on the board finds it.
 */
export const SENSOR_BOARD: readonly { readonly model: I2cModelName; readonly address: number }[] = [
  { model: "bmm350", address: 0x14 },
  { model: "bma530", address: 0x18 },
  { model: "fxl6408", address: 0x44 },
  { model: "bmi270", address: 0x68 },
  { model: "bme688", address: 0x76 },
];

/**
 * Per board, the I²C bus the sensor board hangs from: on the DevKitC-1 the SEN labs' GPIO 8 (SDA)
 * and 9 (SCL) (packs/blocks/<id>/example/board_pins.h); on the IM-V2 its own sensor bus, J15_I2C,
 * SDA GPIO42 and SCL GPIO2 (packs/firmware/esp32-arduino/include/board_pins.h).
 */
export const EMULATED_BOARDS: Readonly<Record<string, DeviceBoard>> = {
  "esp32-s3-devkitc1": { i2c: [{ port: 0, sda: 8, scl: 9, devices: SENSOR_BOARD }] },
  "im-v2": { i2c: [{ port: 0, sda: 42, scl: 2, devices: SENSOR_BOARD }] },
};

export function emulatedBoard(id: string): DeviceBoard {
  return EMULATED_BOARDS[id] ?? { i2c: [] };
}
