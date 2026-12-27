// Línea P, P6: the POT labs' plants: a cell with everything the lab's program sees of it, on an analog
// input, a few digital pins or the I²C bus. The cell's time goes `fast` times quicker (the page says so);
// a divider's capacitor and the program keep their own.
import { type CellSpec, INR18650P28A, NCR18650B, stepCell } from "../power/cells.ts";
import { bq24074, type ChargeState, chargeStep, type ChargerSpec, mcp73831, startCharge } from "../power/charger.ts";
import { type Divider, tau } from "../power/divider.ts";
import { PROTECTED, protect } from "../power/protection.ts";
import { qiChain } from "../power/wireless.ts";
import { Bq25895 } from "../sensors/bq25895.ts";
import { Max17048 } from "../sensors/max17048.ts";
import { Stusb4500 } from "../sensors/stusb4500.ts";
import { type DeviceMaker, knobs, limit, partDevice, round, seconds } from "./catalog-kit.ts";
import { clock, PD_CHARGERS } from "./catalog-power.ts";
import type { PinIo } from "./devices.ts";

/** What the program can cut: with a LOAD_ON pin, the load flows only while it is high. */
const fed = (io: PinIo, pin: string | undefined): boolean => pin === undefined || io.level(pin) === 1;
/** The page's 0 % is a cell left empty for months: under 3 V, where a charger starts slowly. */
const charged = (percent: number): number => (percent <= 0 ? -0.008 : limit(percent / 100, 0, 1));
const spent = (cell: { soc: number }) => limit(round(cell.soc * 100, 1), 0, 100);

/** The pin of a divider with its capacitor: `target()` while it is connected, ground while it is not. */
function dividerPin(io: PinIo, pin: string | undefined, onPin: string | undefined, d: Divider, target: () => number) {
  let from = 0;
  let since = 0;
  let on = d.switched ? onPin !== undefined && io.level(onPin) === 1 : true;
  const after = (s: number): number => {
    const goal = on ? target() : 0;
    return goal + (from - goal) * Math.exp(-s / Math.max(tau(d), 1e-9));
  };
  const now = (): number => after(seconds(io) - since);
  const put = (ahead = 0) => {
    if (pin) io.volts?.(pin, Math.max(0, after(seconds(io) - since + ahead * tau(d))));
  };
  if (d.switched && onPin)
    io.watch(onPin, (level) => {
      if ((level === 1) === on) return;
      from = now();
      since = seconds(io);
      on = level === 1;
      // The curve in a few steps, each with the voltage of its middle: the engine keeps the last one it was told.
      for (const [k, ahead] of [[0, 0.1], [0.25, 0.25], [0.75, 0.25], [1.25, 0.25], [2, 0.5], [3, 0.5], [4, 1], [5, 3]] as const) io.at(io.now() + Math.round(k * tau(d) * io.hz) + 1, () => put(ahead));
    });
  return { put, now, connected: () => on };
}

/**
 * POT-01, 02 and 07: a cell that feeds a load, read through a switched divider; with a MAX17048 on the
 * bus and a DW01A in its way if the options say so. `error` is what this chip's ADC is off by, mV.
 */
const cellNode: DeviceMaker = (pins, io, options) => {
  const spec: CellSpec = NCR18650B;
  const fast = options["fast"] ?? 60;
  const ratio = { top: (options["top"] ?? 100) * 1000, bottom: (options["bottom"] ?? 100) * 1000, farads: (options["nf"] ?? 100) * 1e-9, switched: options["always"] !== 1 };
  const chip = options["gauge"] === 1 && io.attach ? new Max17048() : null;
  if (chip) io.attach?.(chip);
  const tick = clock(io);
  let cell = { soc: 0.6, tempC: 25 };
  let was = Number.NaN;
  let mv = 0;
  let load = 0;
  let volts = 0;
  let amps = 0;
  let guard = PROTECTED;
  const pin = dividerPin(io, pins["ADC"], pins["DIV_ON"], ratio, () => (volts * ratio.bottom) / (ratio.top + ratio.bottom) + mv / 1000);
  const live = (dt: number) => {
    const wanted = fed(io, pins["LOAD_ON"]) ? load : 0;
    amps = cell.soc <= -0.06 || !guard.discharge ? 0 : wanted;
    const n = stepCell(spec, cell, -amps, dt * fast, 25);
    cell = n.cell;
    volts = n.volts;
    if (options["guard"] === 1) guard = protect(guard, volts, guard.trip === "overdischarge" ? amps : wanted, dt); // opened by a current, it waits for the load to go
    chip?.setCell(volts, cell.soc * 100, (-100 * amps * 1000) / spec.capacityMah);
  };
  const input = knobs({ soc: 60, load: 300, error: 0 }, options, (v) => {
    if (v.soc !== was) {
      cell = { soc: limit(v.soc / 100, -0.06, 1), tempC: 25 };
      guard = PROTECTED;
    }
    was = v.soc;
    load = v.load / 1000;
    mv = v.error;
    live(0);
  });
  return partDevice(input, () => {
    live(tick());
    pin.put();
    return { volts: round(volts, 2), left: spent(cell), ma: round(amps * 1000), pinVolts: round(pin.now(), 2), ...(options["guard"] === 1 ? { trip: guard.trip ?? "none" } : {}) };
  });
};

/** Volts of the charger's 75 µA through a 103AT thermistor (BQ24074, SLUS810N, 7.5): 0.30 V is hot, 2.10 V cold. */
export const tsVolts = (tempC: number): number => Math.min(3.2, 75e-6 * 10_000 * Math.exp(3435 * (1 / (tempC + 273.15) - 1 / 298.15)));

/**
 * POT-03 and 04: a linear charger, as the program sees it. Chip 0, the MCP73831: STAT and USB through
 * 10k/18k dividers. Chip 2, the BQ24074: /PGOOD, /CHG, CHG_OFF (/CE), its thermistor and the cell by 100k and 220k.
 */
const chargeNode: DeviceMaker = (pins, io, options) => {
  const big = options["chip"] === 2;
  const charger: ChargerSpec = big ? bq24074(0.79) : mcp73831((options["prog"] ?? 2) * 1000);
  const fast = options["fast"] ?? 60;
  const tick = clock(io);
  let state: ChargeState = startCharge({ soc: 0.1, tempC: 25 });
  let was = Number.NaN;
  let supply = 1;
  let present = 1;
  let ambientC = 25;
  let volts = 0;
  let amps = 0;
  let junctionC = 25;
  let heatW = 0;
  const divided = (v: number) => (v * 18) / 28;
  const input = knobs({ supply: 1, cell: 1, soc: 10, celsius: 25 }, options, (v) => {
    if (v.soc !== was || v.supply !== supply || v.cell !== present) state = startCharge({ soc: v.soc !== was ? charged(v.soc) : state.cell.soc, tempC: v.celsius });
    else if (v.celsius !== ambientC) state = { ...state, cell: { ...state.cell, tempC: v.celsius } };
    was = v.soc;
    supply = v.supply;
    present = v.cell;
    ambientC = v.celsius;
  });
  const analog = (name: string, v: number) => {
    const p = pins[name];
    if (p) io.volts?.(p, v);
  };
  const say = (name: string, low: boolean) => {
    const p = pins[name];
    if (p) io.drive(p, low ? 0 : 1);
  };
  return partDevice(input, () => {
    let left = tick() * fast;
    const off = pins["CHG_OFF"] !== undefined && io.level(pins["CHG_OFF"]) === 1;
    const on = supply === 1 && present === 1 && !off;
    if (!on) {
      const n = stepCell(INR18650P28A, state.cell, 0, left, ambientC);
      state = { ...startCharge(n.cell), stage: state.stage === "done" ? "done" : "precharge" };
      volts = present ? n.volts : 0;
      [amps, heatW, junctionC] = [0, 0, ambientC];
    } else
      do {
        const h = Math.min(5, left);
        left -= h;
        const n = chargeStep({ charger, spec: INR18650P28A, input: { volts: 5, amps: big ? 1.36 : 2 }, ambientC }, state, h);
        ({ state, volts, amps, junctionC, heatW } = n);
      } while (left > 1e-9);
    const busy = on && ["precharge", "current", "voltage"].includes(state.stage);
    const stage = !supply ? "noInput" : !present ? "noCell" : off ? "stopped" : state.stage;
    const inRange = state.stage === "cold" || state.stage === "hot";
    // The BQ24074 goes on saying "charging" while the temperature holds it back, and blinks at 2 Hz once its timer is out.
    if (big) {
      say("PGOOD", supply === 1);
      say("CHG", state.stage === "timeout" ? seconds(io) % 0.5 < 0.25 : busy || (on && inRange));
      analog("TS", tsVolts(state.cell.tempC));
      analog("CELL", (volts * 220) / 320);
    } else {
      analog("USB", supply ? divided(5) : 0);
      // STAT: low while it charges, high when done, let go with no cell (the divider's two halves of 5 V).
      analog("STAT", !supply ? 0 : busy ? 0.02 : stage === "done" ? divided(5) : 1.6);
    }
    return { stage, volts: round(volts, 2), amps: round(amps, 2), left: spent(state.cell), junctionC: round(junctionC), heatW: round(heatW, 2), cellC: round(state.cell.tempC) };
  });
};

/**
 * POT-05 and 10: USB-PD, a switching charger and, if the options say so, the gauge: one cell on one bus.
 * The charger's /CE is pulled up on the board and only a high CHG_ON lowers it; `bus` 0 is a loose SDA wire.
 */
const fastNode: DeviceMaker = (pins, io, options) => {
  if (!io.attach) return null;
  const pd = new Stusb4500();
  const chip = new Bq25895(0.3, NCR18650B);
  const gauge = options["gauge"] === 1 ? new Max17048() : null;
  let wired = true;
  for (const d of [pd, chip, ...(gauge ? [gauge] : [])]) {
    const answer = d.begin.bind(d);
    d.begin = (write) => wired && answer(write);
    io.attach(d);
  }
  const allow = () => {
    chip.ce = pins["CHG_ON"] !== undefined && io.level(pins["CHG_ON"]) === 1 ? 0 : 1;
  };
  const fast = options["fast"] ?? 60;
  const tick = clock(io);
  let plugged = Number.NaN;
  let was = Number.NaN;
  let ambientC = 25;
  let load = 0;
  const input = knobs({ charger: 3, soc: 30, celsius: 25, load: 0, bus: 1 }, options, (v) => {
    wired = v.bus === 1;
    if (v.charger !== plugged) pd.plug(PD_CHARGERS[v.charger] ?? []);
    if (v.soc !== was || v.celsius !== ambientC) chip.setCell({ ...(v.soc !== was ? { soc: limit(v.soc / 100, 0, 1) } : {}), tempC: v.celsius });
    plugged = v.charger;
    was = v.soc;
    ambientC = v.celsius;
    load = v.load / 1000;
  });
  allow();
  chip.step(0, pd.given, ambientC);
  return partDevice(input, () => {
    allow();
    chip.step(tick(), pd.given, ambientC, fed(io, pins["LOAD_ON"]) ? load : 0, fast);
    const { cell, stage } = chip.state;
    gauge?.setCell(chip.volts, cell.soc * 100, (100 * chip.amps * 1000) / NCR18650B.capacityMah);
    return { stage: chip.on ? stage : pd.given ? "stopped" : "noInput", inputVolts: pd.given?.volts ?? 0, volts: round(chip.volts, 2), amps: round(chip.amps, 2), left: spent(cell), cellC: round(cell.tempC) };
  });
};

/** POT-08: a Qi pad under the receiver: how far off its centre, a piece of metal, and the cell it charges. */
const qiNode: DeviceMaker = (pins, io, options) => {
  const charger = mcp73831(2000);
  const fast = options["fast"] ?? 60;
  const tick = clock(io);
  let state = startCharge({ soc: 0.4, tempC: 25 });
  let was = Number.NaN;
  let offset = 0;
  let metal = 0;
  const input = knobs({ offset: 0, metal: 0, soc: 40 }, options, (v) => {
    if (v.soc !== was) state = startCharge({ soc: limit(v.soc / 100, 0, 1), tempC: 25 });
    was = v.soc;
    offset = v.offset;
    metal = v.metal;
  });
  return partDevice(input, () => {
    let left = tick() * fast;
    let amps = 0;
    let volts = 0;
    const link = qiChain({ outW: 2.5, offsetMm: offset, metal: metal === 1, cellV: 3.8 });
    do {
      const h = Math.min(5, left);
      left -= h;
      if (link.stop) {
        const n = stepCell(INR18650P28A, state.cell, 0, h, 25);
        state = startCharge(n.cell);
        volts = n.volts;
      } else ({ state, volts, amps } = chargeStep({ charger, spec: INR18650P28A, input: { volts: 5, amps: 1 }, ambientC: 25 }, state, h));
    } while (left > 1e-9);
    const [on, stat] = [pins["QI_ON"], pins["STAT"]];
    if (on) io.drive(on, link.stop ? 1 : 0);
    if (stat) io.drive(stat, !link.stop && amps > 0 ? 0 : 1);
    const now = qiChain({ outW: Math.max(0.05, amps * 5), offsetMm: offset, metal: metal === 1, cellV: volts });
    return { link: link.stop ?? "ok", volts: round(volts, 2), amps: round(amps, 2), left: spent(state.cell), inWatts: round(link.stop ? now.metalW : now.inW, 2), total: link.stop ? 0 : round(now.total * 100) };
  });
};

export const NODE_DEVICES = { "cell-node": cellNode, "charge-node": chargeNode, "fast-node": fastNode, "qi-node": qiNode } as const satisfies Readonly<Record<string, DeviceMaker>>;
