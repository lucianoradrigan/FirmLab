import type { LessonEntry } from "@/domain/lesson";
import { GUIDED } from "@/content/guided";

// The Sensors track (Etapa 16.4), on the ESP32-S3 DevKitC-1: one lab per sensor block of the
// library (packs/blocks, docs/bloques.md). The code tab shows the block itself (BLK-<id>, collected
// by tools/firmware/handbook.ts). Every block builds for the ESP32-S3 (make blocks-build); none has
// run on a board in FirmLab yet: so says `status`. SEN-01…05 also run whole in QEMU (Etapa 27), and SEN-06 only there (C3.5);
// the drivers' maths are checked against sim-core's models (gold test, docs/emulacion.md).
// Pins are the examples' (example/board_pins.h).

// Etapa 17.5: the driver and its example run in the browser as WebAssembly (not an ESP32 emulator).
const WASM_STATUS = "block library · builds for the ESP32-S3; the driver runs in the browser (WebAssembly), not yet run on a board";
// C3.5: ESP-IDF's own SPI driver, with its DMA, only runs whole: in QEMU, with a virtual card.
const CARD_STATUS = "block library · emulated: ESP32-S3 in QEMU with a virtual card, not yet run on a board";
const CARD_PREVIEW = { widget: "driver-qemu" } as const;
const PREVIEW = { widget: "driver-wasm" } as const;

export const sensorLessons: readonly LessonEntry[] = [
  {
    kind: "lesson",
    id: "SEN-01",
    track: "sensors",
    title: "I²C bus scan",
    status: WASM_STATUS,
    preview: PREVIEW,
    heading: "Find every device on the I²C bus",
    goal: "Bring up the I²C master with the firmlab-i2c block, scan the 112 valid addresses and explain each one that answers: the first step before any sensor driver.",
    learn: ["I²C addressing", "ACK and NACK", "pull-ups", "the sensor_bus_t interface"],
    usb: true,
    pins: [{ pin: "8", role: "SDA", side: "L" }, { pin: "9", role: "SCL", side: "L" }, { pin: "3V3", idx: 0, role: "sensor VCC", side: "L", kind: "power" }, { pin: "GND", idx: 21, role: "GND", side: "L", kind: "gnd" }],
    cmd: "make blocks-build BLOCKS=firmlab-i2c && pio run -d .cache/blocks-build/firmlab-i2c -t upload -t monitor",
    code: "BLK-firmlab-i2c",
    guided: GUIDED["SEN-01"],
    wiring: {
      rows: [
        ["GPIO 8", "sensor SDA", "board_pins.h: BOARD_I2C_SDA"],
        ["GPIO 9", "sensor SCL", "board_pins.h: BOARD_I2C_SCL"],
        ["3V3 and GND", "sensor VCC and GND", "3.3 V parts only; breakouts usually bring their pull-ups"],
      ],
    },
    steps: ["Wire one or more I²C breakouts to GPIO 8 and 9 with the board unplugged.", "Build the block's example and open the monitor.", "Unplug one sensor and scan again."],
    note: "A device answers only if SDA and SCL have pull-ups (2.2–10 kΩ to 3.3 V). The same scan runs on the Arduino Uno in the browser against the sensor models: see the gold test in docs/emulacion.md. Related: the handbook's <code>02_i2c_probe</code>.",
  },
  {
    kind: "lesson",
    id: "SEN-02",
    track: "sensors",
    title: "BME688 environment",
    status: WASM_STATUS,
    preview: PREVIEW,
    heading: "Temperature, pressure, humidity and gas with the BME688",
    goal: "Read the BME688 in forced mode with the bme688 block and understand why a raw ADC value needs the chip's calibration words before it is a temperature.",
    learn: ["forced mode", "calibration coefficients", "integer compensation", "gas resistance"],
    usb: true,
    pins: [{ pin: "8", role: "SDA", side: "L" }, { pin: "9", role: "SCL", side: "L" }, { pin: "3V3", idx: 0, role: "sensor VCC", side: "L", kind: "power" }, { pin: "GND", idx: 21, role: "GND", side: "L", kind: "gnd" }],
    cmd: "make blocks-build BLOCKS=bme688 && pio run -d .cache/blocks-build/bme688 -t upload -t monitor",
    code: "BLK-bme688",
    guided: GUIDED["SEN-02"],
    wiring: {
      rows: [
        ["GPIO 8", "sensor SDA", "board_pins.h: BOARD_I2C_SDA"],
        ["GPIO 9", "sensor SCL", "board_pins.h: BOARD_I2C_SCL"],
        ["3V3 and GND", "sensor VCC and GND", "3.3 V parts only; breakouts usually bring their pull-ups"],
      ],
    },
    steps: ["Wire the BME688 (address 0x77 with SDO high).", "Build the example and read the four values every second.", "Breathe on the sensor and watch humidity and gas resistance."],
    note: "The gas value is a resistance, not a concentration: turning it into air quality takes Bosch's BSEC library and a calibration period. The driver's maths are checked twice: against the datasheet's float formulas (pytest of bme688-smbus) and against the sim-core model on the Uno (gold test).",
  },
  {
    kind: "lesson",
    id: "SEN-03",
    track: "sensors",
    title: "BMI270 motion",
    status: WASM_STATUS,
    preview: PREVIEW,
    heading: "Load the BMI270's configuration file and read motion",
    goal: "Upload the BMI270's 8 KB configuration file, check INTERNAL_STATUS, and read acceleration and rotation at a chosen ODR and range.",
    learn: ["sensor firmware upload", "INTERNAL_STATUS", "ODR and range", "LSB to physical units"],
    usb: true,
    pins: [{ pin: "8", role: "SDA", side: "L" }, { pin: "9", role: "SCL", side: "L" }, { pin: "3V3", idx: 0, role: "sensor VCC", side: "L", kind: "power" }, { pin: "GND", idx: 21, role: "GND", side: "L", kind: "gnd" }],
    cmd: "make blocks-build BLOCKS=bmi270 && pio run -d .cache/blocks-build/bmi270 -t upload -t monitor",
    code: "BLK-bmi270",
    guided: GUIDED["SEN-03"],
    wiring: {
      rows: [
        ["GPIO 8", "sensor SDA", "board_pins.h: BOARD_I2C_SDA"],
        ["GPIO 9", "sensor SCL", "board_pins.h: BOARD_I2C_SCL"],
        ["3V3 and GND", "sensor VCC and GND", "3.3 V parts only; breakouts usually bring their pull-ups"],
      ],
    },
    steps: ["Wire the BMI270 (0x68 with SDO low).", "Build the example and check the status line.", "Tilt the board and turn it."],
    note: "Related: the handbook's <code>05_bmi270_mqtt</code>, which sends these readings over MQTT (lab IOT-02 does the same with blocks). The configuration file is Bosch's (BSD-3-Clause, v2.113.0) and travels with its notice.",
  },
  {
    kind: "lesson",
    id: "SEN-04",
    track: "sensors",
    title: "BMM350 compass",
    status: WASM_STATUS,
    preview: PREVIEW,
    heading: "A compass with the BMM350 magnetometer",
    goal: "Read the magnetic field with the bmm350 block, see the two dummy bytes and the OTP calibration, and turn the horizontal field into a heading.",
    learn: ["dummy bytes", "OTP calibration", "hard-iron offset", "atan2 heading"],
    usb: true,
    pins: [{ pin: "8", role: "SDA", side: "L" }, { pin: "9", role: "SCL", side: "L" }, { pin: "3V3", idx: 0, role: "sensor VCC", side: "L", kind: "power" }, { pin: "GND", idx: 21, role: "GND", side: "L", kind: "gnd" }],
    cmd: "make blocks-build BLOCKS=bmm350 && pio run -d .cache/blocks-build/bmm350 -t upload -t monitor",
    code: "BLK-bmm350",
    guided: GUIDED["SEN-04"],
    wiring: {
      rows: [
        ["GPIO 8", "sensor SDA", "board_pins.h: BOARD_I2C_SDA"],
        ["GPIO 9", "sensor SCL", "board_pins.h: BOARD_I2C_SCL"],
        ["3V3 and GND", "sensor VCC and GND", "only through a breakout with its regulator: the bare chip takes at most 1.98 V on VDD"],
      ],
    },
    steps: ["Wire the BMM350 (0x14 with ADSEL low).", "Build the compass example.", "Turn the board on the table and compare with a phone compass."],
    note: "The Earth's field is 25–65 µT; a magnet, a screwdriver or the USB cable add more than that. A real compass also needs tilt compensation (with the BMI270) and a hard-iron calibration done by rotating the board.",
  },
  {
    kind: "lesson",
    id: "SEN-05",
    track: "sensors",
    title: "FXL6408 chip select",
    status: WASM_STATUS,
    preview: PREVIEW,
    heading: "A chip select behind an I²C expander, and what it costs SPI",
    goal: "Drive pins of an FXL6408 over I²C, measure how long one change takes, and explain why a board that puts an SD card's chip select behind it lowers its SPI clock.",
    learn: ["I/O expanders", "shadow registers", "transaction cost", "SPI clock limits"],
    usb: true,
    pins: [{ pin: "8", role: "SDA", side: "L" }, { pin: "9", role: "SCL", side: "L" }, { pin: "3V3", idx: 0, role: "sensor VCC", side: "L", kind: "power" }, { pin: "GND", idx: 21, role: "GND", side: "L", kind: "gnd" }],
    cmd: "make blocks-build BLOCKS=fxl6408 && pio run -d .cache/blocks-build/fxl6408 -t upload -t monitor",
    code: "BLK-fxl6408",
    guided: GUIDED["SEN-05"],
    wiring: {
      rows: [
        ["GPIO 8", "sensor SDA", "board_pins.h: BOARD_I2C_SDA"],
        ["GPIO 9", "sensor SCL", "board_pins.h: BOARD_I2C_SCL"],
        ["3V3 and GND", "sensor VCC and GND", "3.3 V parts only; breakouts usually bring their pull-ups"],
      ],
    },
    steps: ["Wire the FXL6408 (0x44 with ADDR high) and an LED on its IO0.", "Build the example and watch IO0 blink.", "Measure one change with a logic analyser."],
    note: "The board the blocks come from moved the SD card's chip select to IO0 of an FXL6408 and ran SPI at 4 MHz. The firmlab-sdcard block supports it: cs_io = -1 and a set_cs() callback that keeps CS low for the whole mounted session.",
  },
  {
    kind: "lesson",
    id: "SEN-06",
    track: "sensors",
    title: "microSD log",
    status: CARD_STATUS,
    heading: "Log readings to a CSV file on a microSD card",
    goal: "Mount a microSD card over SPI with the firmlab-sdcard block, append CSV lines that survive a power cut, and unmount it cleanly.",
    learn: ["SD in SPI mode", "FAT and the VFS", "fflush and fsync", "clean unmount"],
    usb: true,
    pins: [{ pin: "11", role: "MOSI (DI)", side: "L" }, { pin: "13", role: "MISO (DO)", side: "L" }, { pin: "12", role: "SCK", side: "L" }, { pin: "10", role: "CS", side: "L" }, { pin: "3V3", idx: 0, role: "card VCC", side: "L", kind: "power" }, { pin: "GND", idx: 21, role: "GND", side: "L", kind: "gnd" }],
    cmd: "make blocks-build BLOCKS=firmlab-sdcard && pio run -d .cache/blocks-build/firmlab-sdcard -t upload -t monitor",
    preview: CARD_PREVIEW,
    code: "BLK-firmlab-sdcard",
    guided: GUIDED["SEN-06"],
    wiring: {
      rows: [
        ["GPIO 11, 13, 12", "card DI, DO, CLK", "SPI2"],
        ["GPIO 10", "card CS", "or an FXL6408 pin (lab SEN-05)"],
        ["3V3 and GND", "card VCC and GND", "3.3 V cards only"],
      ],
    },
    steps: ["Format a card as FAT32 on a computer and wire its socket.", "Build the example: it writes ten lines.", "Pull the power in the middle of a run and read the file on the computer."],
    note: "The block never formats a card that fails to mount: a loose contact must not erase data. In Preview the whole firmware runs in QEMU with a virtual card: it does not show how long a real card takes, nor a loose contact.",
  },
];
