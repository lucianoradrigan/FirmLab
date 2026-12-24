// Línea T, T2d.8: smart servos on a half-duplex UART bus, speaking DYNAMIXEL Protocol 1.0 as an AX-12A
// does (ROBOTIS e-Manual, «Protocol 1.0» and «AX-12A», control table). A packet is FF FF ID LENGTH
// INSTRUCTION PARAMS CHECKSUM, the checksum the inverted sum of all after the header; the answer has an
// ERROR byte in the instruction's place. The bytes travel on T3's UART line. DIR high means the
// controller talks on the bus: an answer that comes meanwhile is lost, and two servos with the same ID
// answer at once and spoil each other's bytes.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { bitUs, EIGHT_N_ONE, frameLevels } from "../serial/uart-line.ts";
import { clamp, follow, stamp } from "./plant.ts";

export const DXL = { PING: 1, READ: 2, WRITE: 3, BROADCAST: 0xfe, ERR_RANGE: 0x08, ERR_CHECKSUM: 0x10, ERR_ANGLE: 0x02 } as const;
/** The control table's addresses that the lab uses. */
export const AX12 = { ID: 3, BAUD: 4, DELAY: 5, LED: 25, GOAL: 30, SPEED: 32, POSITION: 36, VOLTAGE: 42, TEMPERATURE: 43 } as const;
export const AX12_DEG = 300 / 1023;
/** The AX-12A's rate for its baud register: 2 000 000 / (value + 1). 34 is close to 57 600. */
export const ax12Baud = (value: number): number => 2_000_000 / (value + 1);

export const checksum = (body: readonly number[]): number => ~body.reduce((a, b) => a + b, 0) & 0xff;
export const packet = (id: number, code: number, params: readonly number[] = []): number[] => {
  const body = [id, params.length + 2, code, ...params];
  return [0xff, 0xff, ...body, checksum(body)];
};

/** One packet out of a stream, byte by byte: null until it is whole. */
export class PacketReader {
  private held: number[] = [];
  push(byte: number): { id: number; code: number; params: number[]; ok: boolean } | null {
    const h = this.held;
    h.push(byte);
    if (h.length === 1 && byte !== 0xff) this.held = [];
    else if (h.length === 2 && byte !== 0xff) this.held = [];
    else if (h.length === 3 && byte === 0xff) h.pop();
    if (this.held.length < 4) return null;
    const length = h[3]!;
    if (length < 2) {
      this.held = [];
      return null;
    }
    if (h.length < 4 + length) return null;
    this.held = [];
    const body = h.slice(2, -1);
    return { id: h[2]!, code: h[4]!, params: h.slice(5, -1), ok: checksum(body) === h.at(-1) };
  }
}

class Ax12 {
  readonly table = new Uint8Array(50);
  at = 512;
  constructor(id: number) {
    this.table[AX12.ID] = id;
    this.table[AX12.BAUD] = 34;
    this.table[AX12.DELAY] = 250;
    this.table[AX12.VOLTAGE] = 111;
    this.table[AX12.TEMPERATURE] = 31;
    this.put(AX12.GOAL, this.at);
  }
  put(addr: number, v: number): void {
    this.table[addr] = v & 0xff;
    this.table[addr + 1] = v >> 8;
  }
  word(addr: number): number {
    return this.table[addr]! + (this.table[addr + 1]! << 8);
  }
  /** 59 rpm without load at 12 V: 354° a second. */
  step(dt: number): void {
    const most = (354 / AX12_DEG) * dt;
    this.at += clamp(this.word(AX12.GOAL) - this.at, -most, most);
    this.put(AX12.POSITION, Math.round(this.at));
  }
  answer(p: { code: number; params: number[]; ok: boolean }): number[] {
    const id = this.table[AX12.ID]!;
    if (!p.ok) return packet(id, DXL.ERR_CHECKSUM);
    if (p.code === DXL.READ) return packet(id, 0, [...this.table.slice(p.params[0]!, p.params[0]! + p.params[1]!)]);
    if (p.code === DXL.WRITE) {
      const [addr, ...data] = p.params as [number, ...number[]];
      if (addr === AX12.GOAL && data[0]! + (data[1] ?? 0) * 256 > 1023) return packet(id, DXL.ERR_ANGLE);
      if (addr + data.length > this.table.length) return packet(id, DXL.ERR_RANGE);
      this.table.set(data, addr);
    }
    return packet(id, 0);
  }
}

export function busServos(pins: Readonly<Record<string, string>>, io: PinIo): PinDevice | null {
  const [tx, rx, dir] = [pins["TX"], pins["RX"], pins["DIR"]];
  if (!tx || !rx || !dir) return null;
  const bit = (bitUs({ format: EIGHT_N_ONE(ax12Baud(34)) }) / 1e6) * io.hz;
  const servos = [new Ax12(1), new Ax12(2)];
  const reader = new PacketReader();
  let [packets, bad, collisions, deaf] = [0, 0, 0, 0];
  let busy = false;
  io.drive(rx, 1);

  const reply = (from: number, answers: readonly (readonly number[])[]) => {
    if (answers.length > 1) collisions++;
    const n = Math.max(...answers.map((a) => a.length));
    // open collector: a 0 from either servo wins. The second one's delay is never quite the same.
    const level = (answer: readonly number[], k: number) => {
      const byte = answer[Math.floor(k / 10)];
      return byte === undefined ? 1 : frameLevels(byte, EIGHT_N_ONE(1))[k % 10]!;
    };
    for (let k = 0; k <= n * 10 + 3; k++)
      io.at(from + Math.round(k * bit), () => {
        const l = answers.every((a, i) => k - i * 3 < 0 || level(a, k - i * 3) === 1) ? 1 : 0;
        if (io.level(dir) !== 0) {
          if (k === 0) deaf++;
          io.drive(rx, 1);
        } else io.drive(rx, l as 0 | 1);
      });
  };
  const got = (byte: number) => {
    const p = reader.push(byte);
    if (!p) return;
    packets++;
    if (!p.ok) bad++;
    const who = servos.filter((s) => p.id === s.table[AX12.ID] || p.id === DXL.BROADCAST);
    const answers = who.map((s) => s.answer(p));
    // a broadcast is never answered, except a ping
    if (answers.length && (p.id !== DXL.BROADCAST || p.code === DXL.PING)) reply(io.now() + Math.round(((250 * 2) / 1e6) * io.hz), answers);
  };
  io.watch(tx, (level) => {
    // a start bit, with the buffer turned towards the bus
    if (level !== 0 || busy || io.level(dir) !== 1) return;
    busy = true;
    const from = io.now();
    let value = 0;
    for (let i = 1; i <= 9; i++)
      io.at(from + Math.round((i + 0.5) * bit), () => {
        const l = io.level(tx) === 0 ? 0 : 1;
        if (i <= 8) value |= l << (i - 1);
        else {
          busy = false;
          if (l === 1) got(value);
        }
      });
  });
  const plant = follow(io, 10_000, (dt) => servos.forEach((s) => s.step(dt)));
  let last = "";
  return {
    input(v) {
      if (typeof v["sameId"] === "number") servos[1]!.table[AX12.ID] = v["sameId"] ? 1 : 2;
    },
    poll(): DeviceState | null {
      plant.sync();
      const [a, b] = servos.map((s) => Math.round(s.at * AX12_DEG * 10) / 10) as [number, number];
      const out = { t: stamp(io), servo1: a, servo2: b, led1: servos[0]!.table[AX12.LED] === 1, led2: servos[1]!.table[AX12.LED] === 1, packets, bad, collisions, deaf };
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
