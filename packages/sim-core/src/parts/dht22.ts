// Línea P, P2.4: the DHT22 (Aosong): one open-drain wire. The program holds it low at least 1 ms and lets
// go; the sensor waits 20 to 40 µs, holds it low 80 µs and high 80 µs, and sends 40 bits, most significant
// first: 50 µs low, then 26 to 28 µs high for a 0 and 70 µs for a 1 (section 6). Humidity and temperature
// in tenths, the temperature's sign in its top bit, and the sum of the four bytes. It measures again only
// 2 s after the last time: asked before that, it repeats what it had (section 7, collecting period).
import { cycles, type DeviceMaker, knobs, limit, partDevice, seconds } from "./catalog-kit.ts";

export const DHT22_START_US = 1000;
export const DHT22_PERIOD_S = 2;

/** The five bytes it sends. */
export function dht22Bytes(celsius: number, rh: number): number[] {
  const h = Math.round(limit(rh, 0, 100) * 10);
  const t = Math.round(limit(Math.abs(celsius), 0, celsius < 0 ? 40 : 80) * 10) | (celsius < 0 ? 0x8000 : 0);
  const bytes = [h >> 8, h & 0xff, t >> 8, t & 0xff];
  return [...bytes, bytes.reduce((a, b) => a + b, 0) & 0xff];
}

/** The answer's edges after the wire is let go: when, µs, and the level. */
export function dht22Edges(bytes: readonly number[]): [number, 0 | 1][] {
  const out: [number, 0 | 1][] = [[30, 0], [110, 1]];
  let t = 190;
  for (const byte of bytes)
    for (let i = 7; i >= 0; i--) {
      out.push([t, 0], [t + 50, 1]);
      t += 50 + ((byte >> i) & 1 ? 70 : 27);
    }
  out.push([t, 0], [t + 50, 1]);
  return out;
}

export const dht22: DeviceMaker = (pins, io, options) => {
  const pin = pins["DATA"];
  if (!pin) return null;
  let air = { celsius: 23, rh: 50 };
  let held = { ...air };
  let measured = Number.NEGATIVE_INFINITY;
  let low: number | null = null;
  let busyUntil = 0;
  let [reads, early, short] = [0, 0, 0];
  io.drive(pin, 1);
  io.watch(pin, (level, cycle) => {
    if (cycle < busyUntil) return;
    if (level === 0) {
      low = cycle;
      return;
    }
    if (low === null) return;
    const us = ((cycle - low) / io.hz) * 1e6;
    low = null;
    if (us < DHT22_START_US) {
      short++;
      return;
    }
    if (seconds(io) - measured >= DHT22_PERIOD_S) {
      held = { ...air };
      measured = seconds(io);
    } else early++;
    reads++;
    const edges = dht22Edges(dht22Bytes(held.celsius, held.rh));
    for (const [at, l] of edges) io.at(cycle + cycles(io, at), () => io.drive(pin, l));
    busyUntil = cycle + cycles(io, (edges.at(-1)?.[0] ?? 0) + 1);
  });
  return partDevice(
    knobs(air, options, (now) => (air = { ...now })),
    () => ({ reads, early, short, celsius: held.celsius, rh: held.rh }),
  );
};
