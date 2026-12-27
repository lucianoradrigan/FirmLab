// Línea P, P3, batch 2: the parts a person, a magnet, a line on the floor or the air moves. A knob that
// bounces, a stick, a switch; five that give a voltage; one chip on the I²C bus.
import { Apds9960, SWIPES } from "../sensors/apds9960.ts";
import { Max30102 } from "../sensors/max30102.ts";
import { type DeviceMaker, knobs, limit, onBus, partDevice, round, seconds } from "./catalog-kit.ts";

/** A quarter of a detent turned by hand, and how a contact bounces (the sheet's most is 2 ms). */
const QUARTER_S = 5e-3;
const BOUNCES_S = [0.3e-3, 0.7e-3, 1.1e-3, 1.6e-3] as const;

/** Rotary encoder: a whole cycle of its two contacts for each detent; both are open (high) at rest. */
const encoder: DeviceMaker = (pins, io, options) => {
  const [clk, dt, sw] = [pins["CLK"], pins["DT"], pins["SW"]];
  if (!clk || !dt || !sw) return null;
  let target = 0;
  let quarter = 0;
  let turning = false;
  let bounce = true;
  let edges = 0;
  const wave = (q: number): readonly [0 | 1, 0 | 1] => ([[1, 1], [0, 1], [0, 0], [1, 0]] as const)[((q % 4) + 4) % 4]!;
  const put = (pin: string, level: 0 | 1) => {
    io.drive(pin, level);
    edges++;
    if (!bounce) return;
    BOUNCES_S.forEach((s, i) => io.at(io.now() + Math.round(s * io.hz), () => {
      io.drive(pin, i % 2 === 0 ? ((1 - level) as 0 | 1) : level);
      edges++;
    }));
  };
  const turn = () => {
    const left = target * 4 - quarter;
    turning = left !== 0;
    if (!turning) return;
    const was = wave(quarter);
    quarter += Math.sign(left);
    const is = wave(quarter);
    if (is[0] !== was[0]) put(clk, is[0]);
    else put(dt, is[1]);
    io.at(io.now() + Math.round(QUARTER_S * io.hz), turn);
  };
  for (const pin of [clk, dt, sw]) io.drive(pin, 1);
  return partDevice(
    knobs({ detents: 0, press: 0, bounce: 1 }, options, (v) => {
      target = Math.round(v.detents);
      bounce = v.bounce >= 0.5;
      io.drive(sw, v.press >= 0.5 ? 0 : 1);
      if (!turning) turn();
    }),
    () => ({ detents: Math.trunc(quarter / 4) + 0, edges }),
  );
};

/** Two potentiometers that return to the middle, and a switch to ground under them. */
const joystick: DeviceMaker = (pins, io, options) => {
  const [x, y, sw] = [pins["VRX"], pins["VRY"], pins["SW"]];
  if (!x || !y || !sw || !io.volts) return null;
  const vcc = options["vcc"] ?? 5;
  const at = (percent: number) => (vcc / 2) * (1 + limit(percent, -100, 100) / 100);
  let now = { x: vcc / 2, y: vcc / 2 };
  return partDevice(
    knobs({ x: 0, y: 0, press: 0 }, options, (v) => {
      now = { x: at(v.x), y: at(v.y) };
      io.volts?.(x, now.x);
      io.volts?.(y, now.y);
      io.drive(sw, v.press >= 0.5 ? 0 : 1);
    }),
    () => ({ vx: round(now.x, 2), vy: round(now.y, 2) }),
  );
};

/** PIR module, already settled: high while something warm moves, and `hold` seconds more. */
const pir: DeviceMaker = (pins, io, options) => {
  const out = pins["OUT"];
  if (!out) return null;
  let moving = false;
  let hold = 3;
  let until = 0;
  let high = false;
  let times = 0;
  const put = (level: boolean) => {
    if (level && !high) times++;
    high = level;
    io.drive(out, level ? 1 : 0);
  };
  const check = () => {
    if (!moving && high && seconds(io) >= until - 1e-6) put(false);
  };
  put(false);
  return partDevice(
    knobs({ moving: 0, hold: 3 }, options, (v) => {
      hold = Math.max(0.3, v.hold);
      const stopped = moving && v.moving < 0.5;
      moving = v.moving >= 0.5;
      if (moving) put(true);
      else if (stopped) {
        until = seconds(io) + hold;
        io.at(io.now() + Math.round(hold * io.hz), check);
      }
    }),
    () => ({ high, times }),
  );
};

/** Interlink's typical part, off the resistance axis of its figures 3 and 4: 1.25 kΩ at 1 kg; over 1 MΩ untouched. */
export const fsrOhms = (grams: number): number => (grams < 10 ? 1e7 : 1250 * (grams / 1000) ** -0.72);
const fsr: DeviceMaker = (pins, io, options) => {
  const out = pins["OUT"];
  if (!out || !io.volts) return null;
  const vcc = options["vcc"] ?? 5;
  let ohms = 1e7;
  const volts = () => (vcc * 10_000) / (10_000 + ohms);
  return partDevice(
    knobs({ grams: 0 }, options, (v) => {
      ohms = fsrOhms(v.grams);
      io.volts?.(out, volts());
    }),
    () => ({ ohms: Math.round(ohms), volts: round(volts(), 2) }),
  );
};

/** A microswitch on its closed contact: low at rest, high (the board's pull-up) pressed or with its wire cut. */
const limitSwitch: DeviceMaker = (pins, io, options) => {
  const nc = pins["NC"];
  if (!nc) return null;
  let open = false;
  let started = false;
  return partDevice(
    knobs({ pressed: 0, cut: 0 }, options, (v) => {
      const next = v.pressed >= 0.5 || v.cut >= 0.5;
      const level = (o: boolean): 0 | 1 => (o ? 1 : 0);
      const first = !started;
      if (next === open && !first) return;
      started = true;
      open = next;
      io.drive(nc, level(open));
      if (first || v.cut >= 0.5) return;
      BOUNCES_S.forEach((s, i) => io.at(io.now() + Math.round(s * io.hz), () => open === next && io.drive(nc, level(i % 2 === 0 ? !next : next))));
    }),
    () => ({ closed: !open }),
  );
};

/** A3144: its open collector pulls down over the operate point and lets go under the release point (mT, within its table's limits). */
export const A3144 = { operate: 21, release: 15.5 } as const;
const a3144: DeviceMaker = (pins, io, options) => {
  const out = pins["OUT"];
  if (!out) return null;
  let on = false;
  let times = 0;
  io.drive(out, 1);
  return partDevice(
    knobs({ mt: 0 }, options, (v) => {
      const next = v.mt >= A3144.operate || (on && v.mt > A3144.release);
      if (next === on) return;
      on = next;
      if (on) times++;
      io.drive(out, on ? 0 : 1);
    }),
    () => ({ on, times }),
  );
};

/** Vishay's figure 9: the collector's current against the distance, 1 at 2.5 mm. */
const REFLECT: readonly (readonly [number, number])[] = [[0, 0.03], [1, 0.75], [2.5, 1], [4, 0.9], [6, 0.65], [8, 0.47], [10, 0.35], [12, 0.27], [14, 0.22], [16, 0.2], [30, 0.05]];
export function reflected(mm: number): number {
  const d = limit(mm, 0, 30);
  const i = Math.max(1, REFLECT.findIndex(([at]) => at >= d));
  const [a, b] = [REFLECT[i - 1]!, REFLECT[i]!];
  return a[1] + ((b[1] - a[1]) * (d - a[0])) / (b[0] - a[0]);
}
/** A line sensor's module: the phototransistor pulls its 10 kΩ down where the floor is white; a comparator says it in one bit. */
const tcrt5000: DeviceMaker = (pins, io, options) => {
  const [ao, dout] = [pins["AO"], pins["DO"]];
  if (!ao || !io.volts) return null;
  const vcc = options["vcc"] ?? 5;
  let volts = vcc;
  let dark = false;
  return partDevice(
    knobs({ floor: 0, mm: 4 }, options, (v) => {
      const share = [1, 0.35, 0.06][Math.round(limit(v.floor, 0, 2))]!;
      volts = Math.max(0.2, vcc - 10 * 1 * share * reflected(v.mm)); // 1 mA (page 1) through 10 kΩ
      dark = volts > vcc / 2;
      io.volts?.(ao, volts);
      if (dout) io.drive(dout, dark ? 1 : 0);
    }),
    () => ({ volts: round(volts, 2), dark }),
  );
};

/** DFRobot's own example: 520 counts of the Uno in the air, 260 in water. */
export const SOIL = { dry: (520 * 5) / 1023, water: (260 * 5) / 1023 } as const;
const soil: DeviceMaker = (pins, io, options) => {
  const out = pins["OUT"];
  if (!out || !io.volts) return null;
  let volts = 0;
  return partDevice(
    knobs({ wet: 30 }, options, (v) => {
      volts = SOIL.dry - ((SOIL.dry - SOIL.water) * limit(v.wet, 0, 100)) / 100;
      io.volts?.(out, volts);
    }),
    () => ({ volts: round(volts, 2) }),
  );
};

/** MQ-2: the LPG line of its figure 1, up to its flat line in clean air. Ro 10 kΩ and a load of 5 kΩ. */
export const mq2Ratio = (ppm: number): number => Math.min(9.7, ppm <= 0 ? 9.7 : 1.6 * (ppm / 200) ** -0.4645);
const mq2: DeviceMaker = (pins, io, options) => {
  const ao = pins["AO"];
  if (!ao || !io.volts) return null;
  const vcc = options["vcc"] ?? 5;
  let volts = 0;
  let hot = true;
  return partDevice(
    knobs({ ppm: 0, heater: 1 }, options, (v) => {
      hot = v.heater >= 0.5;
      const rs = hot ? mq2Ratio(v.ppm) * 10_000 : 1e7;
      volts = (vcc * 5000) / (5000 + rs);
      io.volts?.(ao, volts);
    }),
    () => ({ volts: round(volts, 2), hot }),
  );
};

const apds9960: DeviceMaker = (_pins, io, options) => {
  const chip = new Apds9960(() => seconds(io));
  let was = 0;
  return onBus(
    io,
    chip,
    knobs({ mm: 200, lux: 200, swipe: 0 }, options, (v) => {
      chip.set(v.mm, v.lux);
      const way = Math.round(v.swipe);
      if (way !== was && way > 0) chip.swipe(SWIPES[way - 1] ?? "up");
      was = way;
    }),
    () => ({ gestures: chip.gesturesOn, missed: chip.missed }),
  );
};

const max30102: DeviceMaker = (_pins, io, options) => {
  const chip = new Max30102(() => seconds(io));
  return onBus(
    io,
    chip,
    knobs({ finger: 1, bpm: 72 }, options, (v) => chip.set(v.finger === 1, limit(v.bpm, 40, 180))),
    () => ({ measuring: chip.measuring, rate: chip.measuring ? chip.rate : 0, lost: chip.lost }),
  );
};

export const INPUT_DEVICES = { encoder, joystick, pir, fsr, "limit-switch": limitSwitch, a3144, tcrt5000, soil, mq2, apds9960, max30102 } as const satisfies Readonly<Record<string, DeviceMaker>>;
