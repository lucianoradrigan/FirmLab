// Etapa 27.0: what is wired to each emulated board, for the device server. The sensor board of the
// SEN labs is the same one the WebAssembly engine puts on its bus (wasm/worker.ts uses this list).

import type { I2cModelName } from "../sensors/catalog.ts";
import { Mcp3008 } from "../sensors/spi.ts";
import { framed } from "../spi/bus-device.ts";
import { Rc522 } from "../spi/rc522.ts";
import { St7789 } from "../spi/st7789.ts";
import type { Clock } from "../sensors/timing.ts";
import type { DeviceModel } from "../parts/devices.ts";
import type { DeviceBoard, SpiWiring } from "./host.ts";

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
/**
 * Etapa 27.4: the SPI parts of the course on the DevKitC-1, on the pins of esp-labs' kit
 * (upstream/esp-labs/kit/include/pins.h):
 *  - the 1.9" ST7789 display on SPI2 (FSPI): CS GPIO10, D/C GPIO9 (SCLK 12, MOSI 11);
 *  - the RC522 reader on SPI3: SS GPIO15 (SCK 16, MOSI 17, MISO 18), its IRQ to GPIO13;
 *  - an MCP3008 ADC on SPI2 with CS GPIO21, for the projects (eight sliders).
 * A part answers only while its chip-select is low, so a lab that wires none of them sees a bus
 * with nothing on it. Each run gets new parts (the cards' contents start over).
 */
export function devkitSpi(clock?: Clock): SpiWiring[] {
  return [
    {
      host: 2,
      devices: [
        { cs: 10, dc: 9, id: "st7789", device: new St7789() },
        { cs: 21, id: "mcp3008", device: framed(new Mcp3008(3.3)) },
      ],
    },
    { host: 3, devices: [{ cs: 15, irq: 13, id: "rc522", device: new Rc522(clock ? { clock } : {}) }] },
  ];
}

/** A NUCLEO pin as FirmLabSPI.cs numbers it: port * 16 + n (PA0 = 0, PB6 = 22, PC7 = 39). */
export const stm32Pin = (port: "A" | "B" | "C" | "D", n: number): number => (port.charCodeAt(0) - 65) * 16 + n;

/**
 * Etapa 27B.3: the same SPI parts on the NUCLEO-G474RE, on SPI1 of the Arduino connector (D13 PA5
 * SCK, D12 PA6 MISO, D11 PA7 MOSI), each with a GPIO chip-select as the libraries drive it:
 *  - the ST7789 display: CS D10 (PB6), D/C D9 (PC7);
 *  - the RC522 reader: SS D8 (PA9), its IRQ to D2 (PA10) from the first time it is selected (C3.6): D2 is
 *    also USART1's RX, and a sketch without a reader keeps it;
 *  - the MCP3008: CS D7 (PA8) (STA-05).
 */
export function nucleoSpi(clock?: Clock): SpiWiring[] {
  return [
    {
      host: 1,
      devices: [
        { cs: stm32Pin("B", 6), dc: stm32Pin("C", 7), id: "st7789", device: new St7789() },
        { cs: stm32Pin("A", 9), irq: stm32Pin("A", 10), irqOnceUsed: true, id: "rc522", device: new Rc522(clock ? { clock } : {}) },
        { cs: stm32Pin("A", 8), id: "mcp3008", device: framed(new Mcp3008(3.3)) },
      ],
    },
  ];
}

/**
 * C3.3: the systems' parts each board can have beside it. QEMU tells this server every edge of a GPIO with
 * its time, and the LEDC's PWM, so a STEP/DIR driver and a motor with its encoder work there; Renode's
 * timers and GPIO do not come here (only the bus and the chip selects), so the NUCLEO has the parts that
 * live on the I²C bus alone.
 */
/** Línea P: the catalogue's parts that need only a bus, digital pins or the ADC's (`io.volts`). */
const CATALOG_ON_PINS: readonly DeviceModel[] = ["ssd1306", "lcd-i2c", "bma530", "tmp102", "pca9685", "charger-1s", "charger-2s", "monitor-3s", "fuel-gauge", "usb-pd", "linear-charger", "cell-node", "charge-node", "fast-node", "qi-node", "sht31", "bh1750", "vl53l0x", "ads1115", "ds3231", "ina219", "ina226", "apds9960", "max30102"];
const ESP32_PARTS: DeviceBoard["parts"] = {
  models: new Set<DeviceModel>(["pca-arm", "step-dir", "encoder-motor", "sd-card", "own-chip", ...CATALOG_ON_PINS]),
  pin: (name) => (/^\d{1,2}$/.test(name) && Number(name) < 49 ? Number(name) : null),
};
const NUCLEO_PARTS: DeviceBoard["parts"] = {
  models: new Set<DeviceModel>(["pca-arm"]),
  pin: (name) => {
    const m = /^P([A-D])(\d{1,2})$/.exec(name);
    return m && Number(m[2]) < 16 ? stm32Pin(m[1] as "A", Number(m[2])) : null;
  },
};

/**
 * Per board, the I²C bus the sensor board hangs from: on the DevKitC-1 the SEN labs' GPIO 8 (SDA)
 * and 9 (SCL) (packs/blocks/<id>/example/board_pins.h); on the IM-V2 its own sensor bus, J15_I2C,
 * SDA GPIO42 and SCL GPIO2 (packs/firmware/esp32-arduino/include/board_pins.h). GPIO9 is also the
 * display's D/C: a lab uses one or the other, as on the bench.
 */
export function emulatedBoard(id: string, clock?: Clock): DeviceBoard {
  switch (id) {
    case "esp32-s3-devkitc1":
    // Línea P, P4.2: the bare module of that board, wired the same.
    case "esp32-s3-wroom-1":
      return { i2c: [{ port: 0, sda: 8, scl: 9, devices: SENSOR_BOARD }], spi: devkitSpi(clock), parts: ESP32_PARTS };
    case "im-v2":
      return { i2c: [{ port: 0, sda: 42, scl: 2, devices: SENSOR_BOARD }] };
    case "nucleo-g474re":
      // Etapa 27B: the NUCLEO in Renode. I2C1 (bus 1) on the Arduino connector, D14 PB9 SDA and
      // D15 PB8 SCL; Renode does not model the pins' alternate functions, so null. The labs wire
      // a BME688 at 0x76 (ST-25, STA-04).
      return {
        i2c: [{ port: 1, sda: null, scl: null, devices: [{ model: "bme688", address: 0x76 }] }],
        spi: nucleoSpi(clock),
        parts: NUCLEO_PARTS,
      };
    default:
      return { i2c: [] };
  }
}

/** The boards the device server knows. */
export const EMULATED_BOARD_IDS = ["esp32-s3-devkitc1", "esp32-s3-wroom-1", "im-v2", "nucleo-g474re"] as const;
