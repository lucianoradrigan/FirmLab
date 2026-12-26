// Línea P, P2 and P3: the devices of the catalogue's parts, by name. A part's sheet (module.json,
// simulation.run) says which one it uses, on which of its signals, what the page may move and what it
// shows. Each runs on any engine with pins or an I²C bus; one that needs what the engine lacks (an
// analog input, a bus) is left out there.
import { Lcd1602 } from "../sensors/lcd1602.ts";
import { Bma530, Tmp102 } from "../sensors/models.ts";
import { Pca9685 } from "../sensors/pca9685.ts";
import { Ssd1306 } from "../sensors/ssd1306.ts";
import { type DeviceMaker, knobs, onBus, round, seconds } from "./catalog-kit.ts";
import { DRIVE_DEVICES } from "./catalog-drive.ts";
import { INPUT_DEVICES } from "./catalog-input.ts";
import { MEASURE_DEVICES } from "./catalog-measure.ts";
import { NODE_DEVICES } from "./catalog-nodes.ts";
import { POWER_DEVICES } from "./catalog-power.ts";
import { SHOW_DEVICES } from "./catalog-show.ts";
import { dht22 } from "./dht22.ts";

const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

const oled: DeviceMaker = (_pins, io, options) => {
  const chip = new Ssd1306(options["address"] ?? 0x3c);
  // The page paints at most some 25 pictures a second: a whole frame over I²C takes longer than that.
  let told = { at: -1, px: "", on: false };
  return onBus(io, chip, () => {}, () => {
    const t = seconds(io);
    if (t - told.at >= 0.04 || t < told.at || chip.lit !== told.on) told = { at: t, px: chip.lit ? hex(chip.picture()) : "", on: chip.lit };
    return { on: told.on, noPump: chip.on && !chip.pump, px: told.px };
  });
};

const lcd: DeviceMaker = (_pins, io, options) => {
  const chip = new Lcd1602(options["address"] ?? 0x27);
  return onBus(io, chip, () => {}, () => ({ line1: chip.text(0), line2: chip.text(1), light: chip.light }));
};

const bma530: DeviceMaker = (_pins, io, options) => {
  const chip = new Bma530();
  return onBus(io, chip, knobs({ ax: 0, ay: 0, az: 1 }, options, (g) => chip.setAccel(g.ax, g.ay, g.az)), () => ({ range: chip.rangeG }));
};

const tmp102: DeviceMaker = (_pins, io, options) => {
  const chip = new Tmp102();
  let set = 25;
  return onBus(io, chip, knobs({ celsius: 23 }, options, (v) => chip.setTemperature((set = v.celsius))), () => ({ celsius: round(Math.round(set / Tmp102.LSB_C) * Tmp102.LSB_C, 4) }));
};

const pca9685: DeviceMaker = (_pins, io, options) => {
  const chip = new Pca9685(options["address"] ?? 0x40);
  return onBus(io, chip, () => {}, () => ({
    awake: !chip.asleep,
    hz: round(chip.hz, 1),
    us0: Math.round(chip.pulseUs(0) ?? 0),
    us1: Math.round(chip.pulseUs(1) ?? 0),
    refused: chip.refused,
  }));
};

export const CATALOG_DEVICES = { dht22, ssd1306: oled, "lcd-i2c": lcd, bma530, tmp102, pca9685, ...POWER_DEVICES, ...NODE_DEVICES, ...MEASURE_DEVICES, ...INPUT_DEVICES, ...DRIVE_DEVICES, ...SHOW_DEVICES } as const satisfies Readonly<Record<string, DeviceMaker>>;
export type CatalogDevice = keyof typeof CATALOG_DEVICES;
export const CATALOG_DEVICE_NAMES = Object.keys(CATALOG_DEVICES) as CatalogDevice[];
export const isCatalogDevice = (name: string): name is CatalogDevice => name in CATALOG_DEVICES;
