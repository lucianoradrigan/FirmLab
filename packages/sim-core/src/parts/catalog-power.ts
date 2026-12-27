// Línea P, P5: the power parts' devices: a cell (or two, or three) with its charger, its gauge or its
// monitor, next to the CPU. The cell's time goes `fast` times quicker, and the part's page says so; the
// chip's own clocks (a watchdog, a protection's delay) keep the program's.
import { bq24074, type ChargeState, chargeStep, type ChargerSpec, mcp73831, startCharge, tp4056 } from "../power/charger.ts";
import { type CellSpec, INR18650P28A, ocv, stepCell } from "../power/cells.ts";
import { Bq25887 } from "../sensors/bq25887.ts";
import { Bq25895 } from "../sensors/bq25895.ts";
import { Bq76920 } from "../sensors/bq76920.ts";
import { Max17048 } from "../sensors/max17048.ts";
import { type PdOffer, Stusb4500 } from "../sensors/stusb4500.ts";
import { type DeviceMaker, knobs, limit, onBus, partDevice, round, seconds } from "./catalog-kit.ts";
import type { PinIo } from "./devices.ts";

const CELL: CellSpec = INR18650P28A;
/** The seconds since the last look, at most a tenth: a pause is not lived through. */
export function clock(io: PinIo): () => number {
  let last = seconds(io);
  return () => {
    const now = seconds(io);
    const dt = limit(now - last, 0, 0.1);
    last = now;
    return dt;
  };
}

/** Its cell gives or takes the page's current; the gauge tells how much is left. */
const gauge: DeviceMaker = (_pins, io, options) => {
  const chip = new Max17048();
  const tick = clock(io);
  const fast = options["fast"] ?? 60;
  let cell = { soc: 0.6, tempC: 25 };
  let was = Number.NaN;
  let amps = 0;
  let volts = 0;
  const live = (dt: number) => {
    const n = stepCell(CELL, cell, cell.soc <= 0 && amps < 0 ? 0 : cell.soc >= 1 && amps > 0 ? 0 : amps, dt * fast, 25);
    cell = n.cell;
    volts = n.volts;
    chip.setCell(volts, cell.soc * 100, (100 * amps * 1000) / CELL.capacityMah);
  };
  const input = knobs({ soc: 60, load: 300 }, options, (v) => {
    if (v.soc !== was) cell = { soc: limit(v.soc / 100, 0, 1), tempC: 25 };
    was = v.soc;
    amps = -v.load / 1000;
    live(0);
  });
  return onBus(io, chip, input, () => {
    live(tick());
    return { volts: round(volts, 3), left: round(cell.soc * 100, 1), hours: amps < 0 ? round((cell.soc * CELL.capacityMah) / 1000 / -amps, 1) : 0, alert: chip.alert };
  });
};

/** The three linear chargers, that speak with one or two pins: pulled low, or let go. */
const LINEAR: readonly { readonly spec: ChargerSpec; readonly amps: number }[] = [
  { spec: mcp73831(2000), amps: 2 },
  { spec: tp4056(1200), amps: 2 },
  { spec: bq24074(0.89), amps: 1.5 },
];
const linear: DeviceMaker = (pins, io, options) => {
  const chip = LINEAR[options["chip"] ?? 0] ?? LINEAR[0]!;
  const [charging, second] = [pins["CHARGING"], pins["SECOND"]];
  if (!charging) return null;
  const tick = clock(io);
  const fast = options["fast"] ?? 60;
  let state: ChargeState = startCharge({ soc: 0.3, tempC: 25 });
  let was = Number.NaN;
  let supply = true;
  let present = true;
  let volts = 0;
  let amps = 0;
  let junctionC = 25;
  const input = knobs({ supply: 1, cell: 1, soc: 30 }, options, (v) => {
    if (v.soc !== was || (v.supply === 1) !== supply || (v.cell === 1) !== present) state = startCharge({ soc: v.soc !== was ? limit(v.soc / 100, -0.1, 1) : state.cell.soc, tempC: 25 });
    was = v.soc;
    supply = v.supply === 1;
    present = v.cell === 1;
  });
  // Low, or the board's pull-up: the pins are open drain (the MCP73831's drives high when it is done).
  const say = (pin: string | undefined, low: boolean) => pin && io.drive(pin, low ? 0 : 1);
  return partDevice(input, () => {
    let left = tick() * fast;
    const on = supply && present;
    if (!on) {
      volts = present ? ocv(state.cell.soc) : 0;
      amps = 0;
      junctionC = 25;
    }
    do {
      const h = Math.min(5, left);
      left -= h;
      if (on) {
        const n = chargeStep({ charger: chip.spec, spec: CELL, input: { volts: 5, amps: chip.amps }, ambientC: 25 }, state, h);
        state = n.state;
        ({ volts, amps, junctionC } = n);
      }
    } while (left > 1e-9);
    const busy = on && ["precharge", "current", "voltage"].includes(state.stage);
    const stage = !supply ? "no-input" : !present ? "no-cell" : state.stage;
    // With no cell a TP4056 blinks its red light (1 to 4 s) with the green one on.
    const blink = options["chip"] === 1 && stage === "no-cell" && seconds(io) % 2 < 1;
    say(charging, busy || blink);
    say(second, options["chip"] === 2 ? supply : supply && (stage === "no-cell" || stage === "done"));
    return { stage, volts: round(volts, 2), amps: round(amps, 2), left: round(state.cell.soc * 100, 0), junctionC: round(junctionC, 0) };
  });
};

/** What is plugged in: volts and the most amps. */
const INPUTS = [null, { volts: 5, amps: 0.5 }, { volts: 5, amps: 3 }, { volts: 9, amps: 2 }] as const;
const fast1s: DeviceMaker = (_pins, io, options) => {
  const chip = new Bq25895(0.3);
  const tick = clock(io);
  const fast = options["fast"] ?? 60;
  let supply: (typeof INPUTS)[number] = INPUTS[2];
  let ambientC = 25;
  let was = Number.NaN;
  const input = knobs({ supply: 2, soc: 30, celsius: 25 }, options, (v) => {
    supply = INPUTS[v.supply] ?? null;
    if (v.soc !== was || v.celsius !== ambientC) chip.setCell({ ...(v.soc !== was ? { soc: limit(v.soc / 100, 0, 1) } : {}), tempC: v.celsius });
    was = v.soc;
    ambientC = v.celsius;
  });
  chip.step(0, supply, ambientC);
  return onBus(io, chip, input, () => {
    chip.step(tick(), supply, ambientC, 0, fast);
    const { cell, stage } = chip.state;
    return { stage: chip.on ? stage : supply ? "off" : "no-input", volts: round(chip.volts, 2), amps: round(chip.amps, 2), left: round(cell.soc * 100, 0), cellC: round(cell.tempC, 0) };
  });
};

/** A cell may be put past full, to see what the program does: 110 % rests at 4.30 V. */
const OVER = 1.1;

const charger2s: DeviceMaker = (_pins, io, options) => {
  const chip = new Bq25887();
  const tick = clock(io);
  const fast = options["fast"] ?? 60;
  let supply: { volts: number; amps: number } | null = null;
  let was = "";
  const input = knobs({ supply: 1, top: 60, bottom: 50 }, options, (v) => {
    supply = v.supply === 1 ? { volts: 5, amps: 3 } : null;
    const now = `${v.top} ${v.bottom}`;
    if (now !== was) chip.setCells([{ soc: limit(v.top / 100, 0, OVER), tempC: 25 }, { soc: limit(v.bottom / 100, 0, OVER), tempC: 25 }]);
    was = now;
  });
  return onBus(io, chip, input, () => {
    chip.step(tick(), supply, 25, fast);
    const [top, bottom] = chip.cellVolts;
    return { top: round(top, 3), bottom: round(bottom, 3), pack: round(top + bottom, 2), amps: round(chip.amps, 2), draining: chip.draining[0] ? "top" : chip.draining[1] ? "bottom" : "none", done: chip.state.done };
  });
};

/** What the BQ76920 takes off a cell by itself: 50 mA at most (p. 24). */
const BALANCE_A = 0.05;
const monitor3s: DeviceMaker = (_pins, io, options) => {
  const chip = new Bq76920();
  const tick = clock(io);
  const fast = options["fast"] ?? 300;
  let cells = [0.55, 0.5, 0.52].map((soc) => ({ soc, tempC: 25 }));
  let was = "";
  let amps = 0;
  const input = knobs({ amps: 0, c1: 55, c2: 50, c3: 52 }, options, (v) => {
    amps = v.amps;
    const now = `${v.c1} ${v.c2} ${v.c3}`;
    if (now !== was) cells = [v.c1, v.c2, v.c3].map((c) => ({ soc: limit(c / 100, 0, 1), tempC: 25 }));
    was = now;
  });
  return onBus(io, chip, input, () => {
    const dt = tick();
    const flows = amps > 0 ? chip.chargeOn : chip.dischargeOn;
    const next = cells.map((c, i) => stepCell(CELL, c, (flows ? amps : 0) - (chip.balancing(i) ? BALANCE_A : 0), dt * fast, 25));
    cells = next.map((n) => n.cell);
    const volts = next.map((n) => n.volts);
    chip.step(volts, dt);
    const taking = [1, 2, 3].filter((i) => chip.balancing(i - 1));
    return { c1: round(volts[0]!, 3), c2: round(volts[1]!, 3), c3: round(volts[2]!, 3), balancing: taking.length ? taking.join(" + ") : "none", charge: chip.chargeOn, discharge: chip.dischargeOn, amps: flows ? amps : 0 };
  });
};

/** What a wall charger offers: nothing, 5 V alone, or the PD profiles usual at 18, 45 and 65 W. */
const v = (volts: number, amps: number): PdOffer => ({ volts, amps });
export const PD_CHARGERS: readonly (readonly PdOffer[])[] = [[], [v(5, 0.5)], [v(5, 3), v(9, 2)], [v(5, 3), v(9, 3), v(15, 3), v(20, 2.25)], [v(5, 3), v(9, 3), v(15, 3), v(20, 3.25)]];
const pd: DeviceMaker = (_pins, io, options) => {
  const chip = new Stusb4500();
  let at = Number.NaN;
  return onBus(
    io,
    chip,
    knobs({ charger: 3 }, options, (now) => {
      if (now.charger !== at) chip.plug(PD_CHARGERS[now.charger] ?? []);
      at = now.charger;
    }),
    () => ({ volts: round(chip.given?.volts ?? 0, 2), amps: round(chip.given?.amps ?? 0, 2), profile: chip.profile }),
  );
};

export const POWER_DEVICES = { "fuel-gauge": gauge, "linear-charger": linear, "charger-1s": fast1s, "charger-2s": charger2s, "monitor-3s": monitor3s, "usb-pd": pd } as const satisfies Readonly<Record<string, DeviceMaker>>;

