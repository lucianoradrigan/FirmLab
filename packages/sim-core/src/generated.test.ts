import { expect, it } from "vitest";
import { anyValue, int, mutate, pick, type Random, randomFrom } from "../../pack-schema/src/generated.ts";
import { ClientMessageSchema, isUnknownServerType, ServerMessageSchema } from "./protocol.ts";
import { can, canCrc, canFrame, type CanNode } from "./serial/can.ts";
import { bitUs, trace, transmit, type UartEnd, type UartFormat } from "./serial/uart-line.ts";

// C2.6: inputs made from a seed, against rules that must always hold. FUZZ_CASES=100000 for a long run.
const CASES = Number(process.env.FUZZ_CASES ?? 4000);
const SEEDS = [1, 2, 3, 4];
const each = (seed: number, one: (r: Random, i: number) => unknown) => {
  const r = randomFrom(seed);
  for (let i = 0; i < CASES / SEEDS.length; i++) one(r, i);
};
const TIME = 20_000 + CASES;

const MESSAGES = [
  { v: 1, type: "load", board: "arduino-uno-r3", format: "hex", url: "blob:x", features: ["caps"] },
  { v: 1, type: "i2c", model: "bme280", address: 0x76, values: { t: 21 }, raw: null },
  { v: 1, type: "uart-rx", port: "usart2", bytes: [1, 2, 255] },
  { v: 1, type: "pace", rate: 0.25 },
  { v: 1, type: "pin", pin: "PB5", state: { kind: "pwm", hz: 490, duty: 0.5 }, at: 2 },
  { v: 1, type: "display", id: "a", width: 10, height: 10, x: 0, y: 0, w: 5, h: 5, rgb565: "" },
  { v: 1, type: "i2c-log", entries: [{ at: 1, address: 3, op: "read", reg: null, ack: true, bytes: [1] }] },
];

it.each(SEEDS)("a message of the protocol is read or refused, and what is read can be sent again (seed %i)", (seed) => {
  let read = 0;
  each(seed, (r, i) => {
    const message = i % 10 === 0 ? anyValue(r) : i % 10 === 1 ? pick(r, MESSAGES) : mutate(r, pick(r, MESSAGES));
    isUnknownServerType(message);
    for (const schema of [ClientMessageSchema, ServerMessageSchema]) {
      const parsed = schema.safeParse(message);
      if (!parsed.success) continue;
      read++;
      expect(schema.safeParse(JSON.parse(JSON.stringify(parsed.data))).success, JSON.stringify(message)).toBe(true);
    }
  });
  expect(read).toBeGreaterThan(CASES / SEEDS.length / 10);
}, TIME);

it.each(SEEDS)("CAN delivers each message once, by priority, with stuffed bits and a good CRC (seed %i)", (seed) => {
  each(seed, (r) => {
    const nodes: CanNode[] = Array.from({ length: int(r, 1, 6) }, () => ({ id: int(r, 0, 0x7ff), data: Array.from({ length: int(r, 0, 8) }, () => int(r, 0, 255)) }));
    const fault = pick(r, ["none", "hit", "broken", "alone"] as const);
    const { attempts, delivered } = can({ nodes, bitrate: pick(r, [125_000, 500_000, 1_000_000]), fault });
    const what = JSON.stringify({ nodes, fault });
    expect(attempts.length, what).toBeLessThanOrEqual(40);
    expect(new Set(delivered).size, what).toBe(delivered.length);
    const ids = nodes.map((n) => n.id);
    // Two nodes with one identifier collide, and a node alone has nobody to acknowledge it.
    if (fault === "none" && nodes.length > 1 && new Set(ids).size === ids.length) expect(delivered.map((i) => ids[i]), what).toEqual([...ids].sort((a, b) => a - b));
    for (const node of nodes) {
      const stuffed = canFrame(node).filter((b) => b.field !== "ack" && b.field !== "end").slice(0, -1);
      expect(stuffed.map((b) => b.level).join(""), what).not.toMatch(/0{6}|1{6}/);
      expect(canCrc(stuffed.filter((b) => !b.stuff).map((b) => b.level)), what).toBe(0);
    }
  });
}, TIME);

it.each(SEEDS)("a UART line gives back what was sent within its tolerance, and always ends (seed %i)", (seed) => {
  const format = (r: Random): UartFormat => ({
    baud: pick(r, [300, 1200, 9600, 57_600, 115_200, 1_000_000, 2_000_000]),
    dataBits: pick(r, [7, 8, 9]),
    parity: pick(r, ["none", "even", "odd"] as const),
    stopBits: pick(r, [1, 2]),
  } as UartFormat);
  each(seed, (r, i) => {
    const tx = { format: format(r), oversampling: pick(r, [8, 16] as const), ppm: int(r, -50_000, 50_000) } as UartEnd;
    const alike = r() < 0.5;
    const rx = { ...tx, format: alike ? tx.format : format(r), ppm: alike ? (tx.ppm ?? 0) + int(r, -10_000, 10_000) : int(r, -50_000, 50_000) };
    const bytes = Uint8Array.from({ length: int(r, 0, 12) }, () => int(r, 0, 255));
    const breakBits = pick(r, [0, 0, 10, 14]);
    // Up to a twentieth of a bit: more would be a bad line, not a bad receiver.
    const opts = { startUs: pick(r, [0, 1, 1e6, 6e7]) + r() * 100, jitterNs: pick(r, [0, 50]) * bitUs(tx), seed: i, ...(breakBits ? { breakBits } : {}) };
    const got = transmit(bytes, tx, rx, opts);
    const what = JSON.stringify({ tx, rx, opts, bytes: [...bytes] });
    if (alike && !breakBits) expect(got.map((b) => [b.value, b.errors.length]), what).toEqual([...bytes].map((b) => [b & ((1 << tx.format.dataBits) - 1), 0]));
    expect(got.every((b, k) => Number.isFinite(b.atUs) && b.atUs > (got[k - 1]?.atUs ?? 0)), what).toBe(true);
    expect(trace(bytes, tx, rx, opts).bytes, what).toEqual(got);
  });
}, TIME);
