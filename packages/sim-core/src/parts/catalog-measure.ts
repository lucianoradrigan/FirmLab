// Línea P, P3, batch 1: the parts that measure. The I²C ones are chips of ../sensors/measure.ts; the
// others live on the pins: a load cell's converter with its own clock, a thermocouple's, a thermistor in
// its divider and a current sensor's voltage.
import { Ads1115, Bh1750, Ds3231, PowerMonitor, Sht31, Vl53l0x } from "../sensors/measure.ts";
import { type DeviceMaker, knobs, limit, onBus, partDevice, round, seconds } from "./catalog-kit.ts";
import { ds18b20 } from "./one-wire.ts";

const sht31: DeviceMaker = (_pins, io, options) => {
  const chip = new Sht31(() => seconds(io), options["address"] ?? 0x44);
  return onBus(io, chip, knobs({ celsius: 23, rh: 45 }, options, (v) => chip.set(v.celsius, v.rh)), () => ({ early: chip.early, heater: chip.heater }));
};

const bh1750: DeviceMaker = (_pins, io, options) => {
  const chip = new Bh1750(() => seconds(io), options["address"] ?? 0x23);
  return onBus(io, chip, knobs({ lux: 300 }, options, (v) => chip.set(v.lux)), () => ({ powered: chip.powered, full: chip.full }));
};

const vl53l0x: DeviceMaker = (_pins, io, options) => {
  const chip = new Vl53l0x(() => seconds(io));
  let mm = 400;
  return onBus(io, chip, knobs({ mm: 400 }, options, (v) => chip.set((mm = v.mm))), () => ({ seen: mm <= 2000 }));
};

const ads1115: DeviceMaker = (_pins, io, options) => {
  const chip = new Ads1115(() => seconds(io), options["address"] ?? 0x48);
  return onBus(io, chip, knobs({ a0: 1.65, a1: 0.8, a2: 0, a3: 0 }, options, (v) => [v.a0, v.a1, v.a2, v.a3].forEach((x, i) => chip.set(i, x))), () => ({ range: chip.range, clipped: chip.clipped }));
};

const ds3231: DeviceMaker = (_pins, io, options) => {
  const chip = new Ds3231(() => seconds(io));
  let battery = 1;
  return onBus(
    io,
    chip,
    knobs({ celsius: 23, battery: 1 }, options, (v) => {
      chip.setTemperature(v.celsius);
      if (battery >= 0.5 && v.battery < 0.5) chip.forget();
      battery = v.battery;
    }),
    () => ({ text: chip.text, stopped: chip.stopped }),
  );
};

/** A load on the monitor's two terminals: its volts and its amps. */
const monitor =
  (make: (ohms: number, address: number) => PowerMonitor): DeviceMaker =>
  (_pins, io, options) => {
    const chip = make(options["ohms"] ?? 0.1, options["address"] ?? 0x40);
    return onBus(io, chip, knobs({ volts: 5, ma: 250 }, options, (v) => chip.set(v.volts, v.ma / 1000)), () => ({ shuntMv: round(chip.shunt * 1000, 2), over: chip.over, calibrated: chip.calibrated }));
  };

/** The scale's figures, here and in the example: a 5 kg cell of 2 mV/V, and its converter at gain 128. */
export const SCALE = { grams: 5000, mvPerVolt: 2, gain: 128 } as const;
const COUNTS_PER_GRAM = ((SCALE.mvPerVolt / 1000) * SCALE.gain * 2 ** 24) / SCALE.grams;

/** HX711: ten conversions a second; 25, 26 or 27 pulses read one and choose the next. */
const hx711: DeviceMaker = (pins, io, options) => {
  const [dout, sck] = [pins["DOUT"], pins["SCK"]];
  if (!dout || !sck) return null;
  const period = 1 / 10;
  let grams = 0;
  let offset = 0;
  let gain = 128;
  let pulses = 0;
  let word = 0;
  let next = 0;
  let asleep = false;
  let upAt = 0;
  let reads = 0;
  const convert = () => {
    if (asleep || seconds(io) < next - 1e-9) return;
    // The noise its table gives at 10 a second, 50 nV rms, is about 11 counts at 5 V.
    const noise = Math.round(Math.sin(reads * 2.3 + next * 7) * 11);
    const raw = (grams * COUNTS_PER_GRAM + offset) * (gain === 32 ? 0 : gain / 128) + noise;
    word = Math.round(limit(raw, -(2 ** 23), 2 ** 23 - 1)) & 0xffffff;
    pulses = 0;
    io.drive(dout, 0);
  };
  const wait = (s: number) => {
    next = seconds(io) + s;
    io.drive(dout, 1);
    io.at(io.now() + Math.round(s * io.hz), convert);
  };
  wait(0.4);
  io.watch(sck, (level, cycle) => {
    if (level === 1) {
      upAt = cycle;
      if (seconds(io) < next - 1e-9 && pulses === 0) return;
      pulses++;
      if (pulses <= 24) io.drive(dout, (word >> (24 - pulses)) & 1 ? 1 : 0);
      else {
        io.drive(dout, 1);
        gain = pulses === 25 ? 128 : pulses === 26 ? 32 : 64;
        if (pulses === 25) reads++;
      }
      io.at(cycle + Math.round(60e-6 * io.hz), () => {
        if (io.level(sck) !== 1 || upAt !== cycle) return;
        asleep = true;
        io.drive(dout, 1);
      });
      return;
    }
    if (asleep) {
      asleep = false;
      pulses = 0;
      gain = 128;
      wait(0.4); // the settling time after it wakes up
    } else if (pulses === 25) io.at(cycle + Math.round(30e-6 * io.hz), () => pulses >= 25 && wait(period));
  });
  return partDevice(
    knobs({ grams: 0, empty: 40 }, options, (v) => {
      grams = v.grams;
      offset = v.empty * COUNTS_PER_GRAM;
    }),
    () => ({ asleep, reads, over: grams > SCALE.grams }),
  );
};

/** MAX6675: sixteen bits while CS is low; a new conversion only while it is high. */
const max6675: DeviceMaker = (pins, io, options) => {
  const [sck, cs, so] = [pins["SCK"], pins["CS"], pins["SO"]];
  if (!sck || !cs || !so) return null;
  let celsius = 25;
  let open = false;
  let word = 0;
  let left = 0;
  let since = 0;
  let early = 0;
  const put = () => io.drive(so, (word >> 15) & 1 ? 1 : 0);
  io.watch(cs, (level) => {
    if (level === 0) {
      // Pulled low before it finished (0.17 s typical), it gives the one before.
      if (seconds(io) - since >= 0.17) word = (Math.round(limit(celsius, 0, 1023.75) * 4) << 3) | (open ? 4 : 0);
      else early++;
      left = word;
      put();
    } else {
      since = seconds(io);
      word = left;
    }
  });
  io.watch(sck, (level) => {
    if (level === 1 || io.level(cs) !== 0) return;
    word = (word << 1) & 0xffff;
    put();
  });
  return partDevice(
    knobs({ celsius: 180, open: 0 }, options, (v) => {
      celsius = v.celsius;
      open = v.open >= 0.5;
    }),
    () => ({ early, open }),
  );
};

/** Vishay's NTCLE100E3 of 10 kΩ: its own four coefficients (page 4), not the B of a line. */
export function ntcOhms(celsius: number): number {
  const t = celsius + 273.15;
  return 10_000 * Math.exp(-14.6337 + 4791.842 / t - 115334 / t ** 2 - 3.730535e6 / t ** 3);
}
/** The thermistor to GND and 10 kΩ to the supply. */
const ntc: DeviceMaker = (pins, io, options) => {
  const out = pins["OUT"];
  if (!out || !io.volts) return null;
  const vcc = options["vcc"] ?? 5;
  let ohms = 10_000;
  let volts = 0;
  return partDevice(
    knobs({ celsius: 25, fault: 0 }, options, (v) => {
      ohms = ntcOhms(v.celsius);
      volts = v.fault >= 1.5 ? 0 : v.fault >= 0.5 ? vcc : (vcc * ohms) / (ohms + 10_000);
      io.volts?.(out, volts);
    }),
    () => ({ ohms: Math.round(ohms), volts: round(volts, 3) }),
  );
};

/** ACS712-05B: half the supply with no current, 185 mV for each ampere. */
const acs712: DeviceMaker = (pins, io, options) => {
  const out = pins["OUT"];
  if (!out || !io.volts) return null;
  const vcc = options["vcc"] ?? 5;
  let amps = 0;
  const volts = () => limit((vcc / 2 + (0.185 * amps * vcc) / 5), 0, vcc);
  return partDevice(
    knobs({ amps: 0 }, options, (v) => {
      amps = v.amps;
      io.volts?.(out, volts());
    }),
    () => ({ volts: round(volts(), 3), over: Math.abs(amps) > 5 }),
  );
};

export const MEASURE_DEVICES = { ds18b20, sht31, bh1750, vl53l0x, ads1115, ds3231, ina219: monitor(PowerMonitor.ina219), ina226: monitor(PowerMonitor.ina226), hx711, max6675, ntc, acs712 } as const satisfies Readonly<Record<string, DeviceMaker>>;
