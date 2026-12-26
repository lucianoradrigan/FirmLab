// Línea P, P3, batch 4: what shows and what talks. The displays and the radio are SPI chips on the engine's
// bus; the register, the four digits and the serial parts are heard bit by bit on their pins.
import { modbusCrc, modbusSilenceUs } from "../serial/rs485.ts";
import { Ili9341 } from "../spi/ili9341.ts";
import { Max7219 } from "../spi/max7219.ts";
import { Rfm95 } from "../spi/rfm95.ts";
import { cycles, type DeviceMaker, knobs, limit, partDevice, round, seconds } from "./catalog-kit.ts";
import { SerialPeer } from "./serial-peer.ts";

const ili9341: DeviceMaker = (pins, io) => {
  const [cs, dc] = [pins["CS"], pins["DC"]];
  if (!cs || !dc || !io.spi) return null;
  const chip = new Ili9341();
  io.spi({ cs, dc, device: chip });
  // Some eight pictures a second: a whole screen takes longer than that over SPI.
  let told = { at: -1, px: "", on: false };
  let changed = true;
  return partDevice(
    () => {},
    () => {
      const { frame, state } = chip.take();
      changed ||= frame !== null || state !== null;
      const t = seconds(io);
      const on = chip.on && !chip.sleeping;
      if (changed && t - told.at >= 0.12) {
        told = { at: t, px: on ? chip.picture() : "", on };
        changed = false;
      }
      return { on: told.on, px: told.px };
    },
  );
};

const hex = (bytes: readonly number[]): string => bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
const max7219: DeviceMaker = (pins, io) => {
  const cs = pins["CS"];
  if (!cs || !io.spi) return null;
  const chip = new Max7219();
  io.spi({ cs, device: chip });
  return partDevice(() => {}, () => ({ px: hex(chip.lit()), light: chip.intensity * 2 + 1, awake: chip.awake, odd: chip.odd }));
};

/** The 74HC595: a shift register that fills up unseen, and a second one that shows it all at once. */
const hc595: DeviceMaker = (pins, io) => {
  const [ser, clock, latch] = [pins["SER"], pins["SRCLK"], pins["RCLK"]];
  if (!ser || !clock || !latch) return null;
  let inside = 0;
  let shown = 0;
  let latches = 0;
  io.watch(clock, (level) => {
    if (level === 1) inside = ((inside << 1) | (io.level(ser) === 1 ? 1 : 0)) & 0xff;
  });
  io.watch(latch, (level) => {
    if (level !== 1) return;
    shown = inside;
    latches++;
  });
  const dots = (v: number) => Array.from({ length: 8 }, (_, i) => ((v >> (7 - i)) & 1 ? "●" : "○")).join("");
  return partDevice(() => {}, () => ({ leds: dots(shown), inside: dots(inside), latches }));
};

const SEVEN: Readonly<Record<number, string>> = { 0x00: " ", 0x3f: "0", 0x06: "1", 0x5b: "2", 0x4f: "3", 0x66: "4", 0x6d: "5", 0x7d: "6", 0x07: "7", 0x7f: "8", 0x6f: "9", 0x77: "A", 0x7c: "b", 0x39: "C", 0x5e: "d", 0x79: "E", 0x71: "F", 0x40: "-", 0x63: "°" };
/** The TM1637 of a four-digit clock (Titan Micro, pages 3 to 5): two wires, the low bit first, an ACK every byte. */
const tm1637: DeviceMaker = (pins, io) => {
  const [clock, data] = [pins["CLK"], pins["DIO"]];
  if (!clock || !data) return null;
  const digits = new Uint8Array(6);
  let [at, fixed, on, light] = [0, false, false, 0];
  let [bits, value, count] = [-1, 0, 0]; // -1: outside a message
  let command = 0;
  let acks = 0;
  io.drive(data, 1);
  const high = (pin: string) => io.level(pin) !== 0; // let go, its pull-up holds it
  const take = (byte: number) => {
    if (count++ === 0) {
      command = byte;
      if (byte >> 6 === 1) fixed = (byte & 4) !== 0;
      else if (byte >> 6 === 3) at = byte & 7;
      else if (byte >> 6 === 2) [on, light] = [(byte & 8) !== 0, byte & 7];
    } else if (command >> 6 === 3) {
      if (at < 6) digits[at] = byte;
      if (!fixed) at++;
    }
  };
  // Let go and driven high are the same to the chip: only a change of the wire is an edge.
  let [clockWas, dataWas] = [high(clock), high(data)];
  io.watch(data, () => {
    const now = high(data);
    if (now === dataWas) return;
    dataWas = now;
    if (!high(clock)) return;
    if (!now) [bits, value, count] = [0, 0, 0]; // start
    else bits = -1; // stop
  });
  io.watch(clock, () => {
    const now = high(clock);
    if (now === clockWas) return;
    clockWas = now;
    if (bits < 0) return;
    if (now) {
      if (bits < 8) {
        value |= (high(data) ? 1 : 0) << bits;
        bits++;
      } else bits = 9;
    } else if (bits === 8) {
      take(value);
      acks++;
      io.drive(data, 0); // the ACK, from the eighth fall to the ninth
    } else if (bits === 9) {
      io.drive(data, 1);
      [bits, value] = [0, 0];
    }
  });
  const letter = (i: number) => SEVEN[digits[i]! & 0x7f] ?? "?";
  return partDevice(() => {}, () => ({ text: on ? `${letter(0)}${letter(1)}${digits[1]! & 0x80 ? ":" : " "}${letter(2)}${letter(3)}` : "     ", on, light, acks }));
};

/** A Modbus RTU thermometer at the other end of the RS-485 pair: its register 0 is tenths of a degree. */
const rs485Node: DeviceMaker = (pins, io, options) => {
  const [ro, di, de] = [pins["RO"], pins["DI"], pins["DE"]];
  if (!ro || !di || !de) return null;
  const baud = options["baud"] ?? 9600;
  let [celsius, id] = [21.5, 1];
  let [asked, answered, bad, deaf] = [0, 0, 0, 0];
  let frame: number[] = [];
  let lastAt = 0;
  const silence = cycles(io, modbusSilenceUs(baud));
  const close = () => {
    if (io.now() - lastAt < silence || frame.length === 0) return;
    const f = frame;
    frame = [];
    const [lo, hi] = modbusCrc(f.slice(0, -2));
    if (f.length !== 8 || f.at(-2) !== lo || f.at(-1) !== hi) {
      bad++;
      return;
    }
    if (f[0] !== id) return;
    asked++;
    const v = Math.round(limit(celsius, -40, 125) * 10) & 0xffff;
    const body = f[1] !== 3 ? [id, f[1]! | 0x80, 1] : f[2]! || f[3]! || f[4]! || f[5] !== 1 ? [id, 0x83, 2] : [id, 3, 2, v >> 8, v & 0xff];
    // While the board still drives the pair, its transceiver does not listen: the answer is lost.
    if (io.level(de) === 1) deaf++;
    else answered++;
    line.say([...body, ...modbusCrc(body)], () => io.level(de) !== 1);
  };
  const line: SerialPeer = new SerialPeer(io, baud, ro, di, (byte, framed) => {
    if (io.level(de) !== 1) return; // nothing reaches the pair
    frame.push(framed ? byte : 0);
    lastAt = io.now();
    io.at(lastAt + silence, close);
  });
  return partDevice(
    knobs({ celsius: 21.5, id: 1 }, options, (v) => {
      celsius = v.celsius;
      id = v.id;
    }),
    () => ({ asked, answered, bad, deaf }),
  );
};

/** Greenwich's old observatory: a place that is nobody's home. */
export const GPS_AT = { lat: 51.47786, lon: -0.00148 } as const;
/** Degrees as NMEA writes them: ddmm.mmmmm. */
export const nmeaDegrees = (v: number, width: 2 | 3): string => {
  const whole = Math.floor(Math.abs(v));
  return `${String(whole).padStart(width, "0")}${((Math.abs(v) - whole) * 60).toFixed(5).padStart(8, "0")}`;
};
export const nmea = (body: string): string => {
  let sum = 0;
  for (const c of body) sum ^= c.charCodeAt(0);
  return `$${body}*${sum.toString(16).toUpperCase().padStart(2, "0")}\r\n`;
};
/** A NEO-6M: 9600 baud, once a second; 27 s from cold and 1 s from hot (u-blox, page 6), and four satellites at least. */
const gps: DeviceMaker = (pins, io, options) => {
  const tx = pins["TX"];
  if (!tx) return null;
  let [satellites, cold] = [8, false];
  let seen = 0;
  const line = new SerialPeer(io, 9600, tx);
  const two = (v: number) => String(v).padStart(2, "0");
  const beat = () => {
    const wanted = cold ? 27 : 1;
    seen = satellites >= 4 ? Math.min(seen + 1, wanted) : 0;
    const fix = seen >= wanted;
    const s = 12 * 3600 + Math.floor(seconds(io));
    const time = `${two(Math.floor(s / 3600) % 24)}${two(Math.floor(s / 60) % 60)}${two(s % 60)}.00`;
    const where = fix ? `${nmeaDegrees(GPS_AT.lat, 2)},N,${nmeaDegrees(GPS_AT.lon, 3)},W` : ",,,";
    const hdop = fix ? (6 / satellites + 0.3).toFixed(2) : "99.99";
    const text = nmea(`GPRMC,${time},${fix ? "A" : "V"},${where},${fix ? "0.010" : ""},,261226,,,${fix ? "A" : "N"}`) + nmea(`GPGGA,${time},${where},${fix ? 1 : 0},${two(satellites)},${hdop},${fix ? "46.0" : ""},M,${fix ? "45.4" : ""},M,,`);
    line.say(Array.from(text, (c) => c.charCodeAt(0)));
    io.at(io.now() + io.hz, beat);
  };
  io.at(io.now() + Math.round(io.hz / 2), beat);
  return partDevice(
    knobs({ satellites: 8, cold: 0 }, options, (v) => {
      satellites = Math.round(limit(v.satellites, 0, 12));
      if (v.cold >= 0.5 !== cold) seen = 0;
      cold = v.cold >= 0.5;
    }),
    () => ({ fix: seen >= (cold ? 27 : 1), wait: cold && satellites >= 4 ? 27 - seen : 0 }),
  );
};

/** One more node, that sends its temperature every two seconds with a factor of its own. */
const rfm95: DeviceMaker = (pins, io, options) => {
  const cs = pins["CS"];
  if (!cs || !io.spi) return null;
  const chip = new Rfm95((us, fn) => io.at(io.now() + cycles(io, us), fn));
  io.spi({ cs, device: chip });
  if (pins["RST"]) io.watch(pins["RST"], (level) => level === 0 && chip.reset());
  let [snr, factor] = [8, 7];
  let n = 0;
  const hz = options["hz"] ?? 915e6;
  const beat = () => {
    n = (n + 1) % 1000;
    chip.hear(Array.from(`T=21.5 #${n}`, (c) => c.charCodeAt(0)), hz, factor, snr);
    io.at(io.now() + 2 * io.hz, beat);
  };
  io.at(io.now() + io.hz, beat);
  return partDevice(
    knobs({ snr: 8, factor: 7 }, options, (v) => {
      snr = limit(v.snr, -25, 10);
      factor = Math.round(limit(v.factor, 7, 12));
    }),
    () => ({ received: chip.received, missed: chip.missed, why: chip.why || "none", sent: chip.sent, mhz: round(chip.hz / 1e6, 1) }),
  );
};

export const SHOW_DEVICES = { ili9341, max7219, hc595, tm1637, "rs485-node": rs485Node, gps, rfm95 } as const satisfies Readonly<Record<string, DeviceMaker>>;
