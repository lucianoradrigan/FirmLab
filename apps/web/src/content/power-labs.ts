import type { SystemControl, SystemLab, SystemReadout } from "./system-labs";

// Línea P, P6: the POT labs whose program talks with a cell, a charger or both: the plant is a model of
// packages/sim-core/src/parts (catalog-nodes.ts, catalog-power.ts) that runs next to the emulated
// ESP32-S3. The MOD labs and POT-09 need none: their program alone tells everything.

const BOARD = "esp32-s3-devkitc1";
const I2C = { SDA: "8", SCL: "9" } as const;

const soc = (initial: number, min = 0): SystemControl => ({ kind: "slider", id: "soc", min, max: 100, step: 1, initial, unit: "%" });
const celsius: SystemControl = { kind: "slider", id: "celsius", min: -10, max: 60, step: 1, initial: 25, unit: "°C" };
const load = (initial: number): SystemControl => ({ kind: "slider", id: "load", word: "drain", min: 0, max: 3000, step: 100, initial, unit: "mA" });
const charger: SystemControl = { kind: "choice", id: "charger", values: [0, 1, 2, 3], initial: 3 };

/** A loose SDA wire: the chips stop answering, whatever the program does. */
const BUS: SystemControl = { kind: "switch", id: "bus", initial: 1 };

const VOLTS: SystemReadout = { id: "volts", word: "cellVolts", unit: "V" };
const LEFT: SystemReadout = { id: "left", unit: "%" };
const AMPS: SystemReadout = { id: "amps", word: "chargeAmps", unit: "A" };
const STAGE: SystemReadout = { id: "stage", unit: "" };
const CELL_C: SystemReadout = { id: "cellC", unit: "°C" };

/** The cell against time: from empty to over full, with the same ends in every lab. */
const curve = (seconds: number): SystemLab["chart"] => ({ from: "device", series: [{ id: "cellVolts", key: "volts" }], unit: "V", seconds, min: 2, max: 4.4 });

export const POWER_LABS: Readonly<Record<string, SystemLab>> = {
  "POT-01": {
    board: BOARD,
    device: { model: "cell-node", pins: { ADC: "1", DIV_ON: "2" }, options: { load: 0 } },
    controls: [soc(60), load(300), { kind: "slider", id: "error", word: "adcError", min: -60, max: 60, step: 5, initial: 30, unit: "mV" }],
    orders: ["real 3.85", "real 0"],
    readouts: [VOLTS, LEFT, { id: "pinVolts", unit: "V" }],
    chart: null,
    drawing: "cell",
  },
  "POT-02": {
    board: BOARD,
    device: { model: "cell-node", pins: { ADC: "1", DIV_ON: "2", ...I2C }, options: { gauge: 1, load: 0 } },
    controls: [soc(60), load(300), { kind: "slider", id: "error", word: "adcError", min: -60, max: 60, step: 5, initial: 30, unit: "mV" }],
    orders: [],
    readouts: [VOLTS, LEFT, { id: "ma", unit: "mA" }],
    chart: curve(30),
    drawing: "cell",
  },
  "POT-03": {
    board: BOARD,
    device: { model: "charge-node", pins: { PGOOD: "4", CHG: "5", CHG_OFF: "6", TS: "7", CELL: "1" }, options: { chip: 2, fast: 600 } },
    controls: [{ kind: "switch", id: "supply", initial: 1 }, soc(0), celsius],
    orders: [],
    readouts: [STAGE, VOLTS, AMPS, LEFT, CELL_C],
    chart: curve(60),
    drawing: "cell",
  },
  "POT-04": {
    board: BOARD,
    device: { model: "charge-node", pins: { STAT: "1", USB: "2" }, options: { chip: 0, fast: 120 } },
    controls: [{ kind: "switch", id: "supply", initial: 1 }, { kind: "switch", id: "cell", word: "connected", initial: 1 }, soc(10)],
    orders: [],
    readouts: [STAGE, VOLTS, AMPS, { id: "heatW", unit: "W" }, { id: "junctionC", unit: "°C" }],
    chart: { from: "device", series: [{ id: "junctionC" }], unit: "°C", seconds: 60, min: 20, max: 120 },
    drawing: "cell",
  },
  "POT-05": {
    board: BOARD,
    device: { model: "fast-node", pins: { ...I2C, CHG_ON: "4" }, options: {} },
    controls: [charger, soc(30), celsius, BUS],
    orders: [],
    readouts: [STAGE, { id: "inputVolts", unit: "V" }, VOLTS, AMPS, LEFT, CELL_C],
    chart: { from: "device", series: [{ id: "chargeAmps", key: "amps" }], unit: "A", seconds: 30, min: 0, max: 2 },
    drawing: "cell",
  },
  "POT-06": {
    board: BOARD,
    device: { model: "charger-2s", pins: I2C, options: { supply: 1 } },
    controls: [
      { kind: "slider", id: "top", min: 0, max: 110, step: 5, initial: 75, unit: "%" },
      { kind: "slider", id: "bottom", min: 0, max: 110, step: 5, initial: 45, unit: "%" },
    ],
    orders: ["sigue"],
    readouts: [{ id: "top", unit: "V" }, { id: "bottom", unit: "V" }, { id: "pack", unit: "V" }, { id: "draining", unit: "" }],
    chart: { from: "device", series: [{ id: "top" }, { id: "bottom" }], unit: "V", seconds: 60, min: 3, max: 4.4 },
    drawing: "cell",
  },
  "POT-07": {
    board: BOARD,
    device: { model: "cell-node", pins: { ADC: "1", DIV_ON: "2", LOAD_ON: "10" }, options: { guard: 1, fast: 120 } },
    controls: [soc(20), load(800)],
    orders: [],
    readouts: [VOLTS, LEFT, { id: "ma", unit: "mA" }, { id: "trip", unit: "" }],
    chart: curve(30),
    drawing: "cell",
  },
  "POT-08": {
    board: BOARD,
    device: { model: "qi-node", pins: { QI_ON: "4", STAT: "5" }, options: {} },
    controls: [{ kind: "slider", id: "offset", min: 0, max: 20, step: 1, initial: 0, unit: "mm" }, { kind: "switch", id: "metal", initial: 0 }, soc(40)],
    orders: [],
    readouts: [{ id: "link", unit: "" }, { id: "inWatts", unit: "W" }, { id: "total", unit: "%" }, AMPS, VOLTS],
    chart: { from: "device", series: [{ id: "total" }], unit: "%", seconds: 30, min: 0, max: 100 },
    drawing: "cell",
  },
  "POT-10": {
    board: BOARD,
    device: { model: "fast-node", pins: { ...I2C, CHG_ON: "4", LOAD_ON: "10" }, options: { gauge: 1 } },
    controls: [charger, soc(12), celsius, load(600), BUS],
    orders: [],
    readouts: [STAGE, { id: "inputVolts", unit: "V" }, VOLTS, AMPS, LEFT, CELL_C],
    chart: curve(30),
    drawing: "cell",
  },
};
