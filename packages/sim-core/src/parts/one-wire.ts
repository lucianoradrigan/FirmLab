// Línea P, P3: the DS18B20 on its one wire, slot by slot (data sheet, pages 10 to 19 and 25). The
// board pulls the wire down and lets it go; the sensor measures how long, and answers in the same slot.
import type { PinDevice } from "./devices.ts";
import { cycles, type DeviceMaker, knobs, limit, partDevice, round, seconds } from "./catalog-kit.ts";

/** Maxim's CRC-8: x⁸ + x⁵ + x⁴ + 1, the low bit first. */
export function oneWireCrc(bytes: readonly number[]): number {
  let crc = 0;
  for (const byte of bytes) {
    let b = byte;
    for (let i = 0; i < 8; i++, b >>= 1) crc = (crc ^ b) & 1 ? (crc >> 1) ^ 0x8c : crc >> 1;
  }
  return crc;
}

/** Its scratchpad for a temperature, at 9 to 12 bits. */
export function scratchpad(celsius: number, th: number, tl: number, bits: number): number[] {
  const coarse = 1 << (12 - bits);
  const raw = (Math.floor(Math.round(limit(celsius, -55, 125) * 16) / coarse) * coarse) & 0xffff;
  const body = [raw & 0xff, raw >> 8, th, tl, ((bits - 9) << 5) | 0x1f, 0xff, 0x0c, 0x10];
  return [...body, oneWireCrc(body)];
}

const SERIAL = [0x28, 0x46, 0x4c, 0x50, 0x33, 0x01, 0x00];
export const DS18B20_ROM: readonly number[] = [...SERIAL, oneWireCrc(SERIAL)];

type Phase = "idle" | "rom" | "match" | "search" | "function" | "write" | "send" | "converting" | "deaf";

export const ds18b20: DeviceMaker = (pins, io, options): PinDevice | null => {
  const dq = pins["DQ"];
  if (!dq) return null;
  let phase: Phase = "idle";
  let fell: number | null = null;
  let taken: number[] = [];
  let queue: number[] = [];
  let step = 0;
  let celsius = 21;
  let pullup = true;
  let measured = 85; // the value it wakes up with: 0550h
  /** When the conversion under way ends (s); a reset or another command does not stop it. */
  let ready: number | null = null;
  let conversions = 0;
  let resets = 0;
  let [th, tl, bits] = [0x4b, 0x46, 12];
  const us = (n: number) => cycles(io, n);
  const idle = () => (pullup ? 1 : 0); // nobody holds the wire up without its resistor
  const hold = (from: number, to: number) => {
    if (from <= io.now()) io.drive(dq, 0);
    else io.at(from, () => io.drive(dq, 0));
    io.at(to, () => io.drive(dq, idle()));
  };
  const load = (bytes: readonly number[]) => {
    queue = bytes.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> i) & 1));
    phase = "send";
  };
  const romBit = (i: number) => (DS18B20_ROM[i >> 3]! >> (i & 7)) & 1;
  const finish = () => {
    if (ready === null || seconds(io) < ready) return;
    ready = null;
    measured = celsius;
    if (phase !== "converting") return;
    phase = "send";
    queue = [];
  };
  /** A bit the board wrote. */
  const take = (bit: 0 | 1) => {
    if (phase === "search") {
      if (step % 3 === 2) {
        const i = Math.floor(step / 3);
        if (bit !== romBit(i)) phase = "deaf";
        else if (i === 63) phase = "function";
      }
      step++;
      return;
    }
    taken.push(bit);
    if (phase === "write") {
      if (taken.length === 24) {
        const b = (k: number) => taken.slice(k * 8, k * 8 + 8).reduce((n, v, i) => n | (v << i), 0);
        [th, tl, bits] = [b(0), b(1), 9 + ((b(2) >> 5) & 3)];
        phase = "deaf";
      }
      return;
    }
    if (phase === "match") {
      if (bit !== romBit(taken.length - 1)) phase = "deaf";
      else if (taken.length === 64) {
        phase = "function";
        taken = [];
      }
      return;
    }
    if (taken.length < 8 || (phase !== "rom" && phase !== "function")) return;
    const code = taken.reduce((n, v, i) => n | (v << i), 0);
    taken = [];
    step = 0;
    if (phase === "rom") {
      if (code === 0xcc) phase = "function";
      else if (code === 0x33) load(DS18B20_ROM);
      else phase = code === 0x55 ? "match" : code === 0xf0 ? "search" : "deaf";
    } else if (code === 0x44) {
      phase = "converting";
      conversions++;
      ready = seconds(io) + 0.75 / (1 << (12 - bits));
    } else if (code === 0xbe) load(scratchpad(measured, th, tl, bits));
    else if (code === 0x4e) phase = "write";
    else if (code === 0xb4) load([0xff]); // it has its own supply
    else phase = "deaf";
  };
  io.drive(dq, 1);
  io.watch(dq, (level, cycle) => {
    if (level === 0) {
      if (fell !== null) return;
      fell = cycle;
      finish();
      const next = phase === "converting" ? 0 : phase === "send" ? (queue.shift() ?? 1) : phase === "search" && step % 3 < 2 ? (step % 3 === 0 ? romBit(Math.floor(step / 3)) : 1 - romBit(Math.floor(step / 3))) : 1;
      if (next === 0) hold(cycle, cycle + us(30));
      return;
    }
    if (fell === null) return;
    const low = ((cycle - fell) / io.hz) * 1e6;
    fell = null;
    if (low >= 470) {
      resets++;
      phase = "rom";
      taken = [];
      step = 0;
      if (pullup) hold(cycle + us(30), cycle + us(150));
      else io.drive(dq, 0);
      return;
    }
    if (phase === "send" || phase === "converting" || phase === "idle" || phase === "deaf") return;
    if (phase === "search" && step % 3 < 2) return void step++;
    take(low < 30 ? 1 : 0);
  });
  return partDevice(
    knobs({ celsius: 21, pullup: 1 }, options, (v) => {
      celsius = v.celsius;
      if (pullup === v.pullup >= 0.5) return;
      pullup = v.pullup >= 0.5;
      io.drive(dq, idle());
    }),
    () => {
      finish();
      return { measured: conversions > 0 ? round(Math.round(measured * 16) / 16, 4) : 85, conversions, resets };
    },
  );
};
