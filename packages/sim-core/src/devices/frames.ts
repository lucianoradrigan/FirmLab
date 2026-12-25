// Etapa 27.0: the device server's wire protocol. QEMU (hw/misc/esp_edu_dev.c in the edu patch)
// and Renode's bridge send one request per bus operation and wait for its reply, so the devices
// live in one place, sim-core, for every engine. Little endian:
//
//   request: u8 op, u8 bus, u16 length, u64 virtual time in ns, `length` payload bytes
//   reply:   u8 status, u8 0, u16 length, `length` payload bytes
//
// The time is when the operation happens on the wire, on the emulator's virtual clock: the
// timed states of the models (a reset's NACK, a measurement, a data-ready flag) follow the
// firmware's clock, never the host's.

export const DEV_OP = {
  hello: 0,
  /** payload: address (7 bits), read (1) or write (0), SDA pin, SCL pin (0xff: not routed). status: ACK 0, NACK 1. */
  i2cStart: 1,
  /** payload: the bytes written. status: 0 all ACKed, 1 a NACK; reply payload: [bytes taken]. */
  i2cWrite: 2,
  /** payload: count, NACK after the last byte (1). reply payload: the bytes read. */
  i2cRead: 3,
  i2cStop: 4,
  /** payload: chip-select line, level (0 active), pin (0xff: not routed). */
  spiCs: 5,
  /** payload: the bytes out (MOSI). reply payload: the bytes in (MISO), as many. */
  spiXfer: 6,
  /**
   * Only the time: the clock moves. C3.4: the reply's payload is empty, or u32 ns until the next `time` and,
   * for each edge a part will put on a pin until then, u32 ns from now, u8 pin, u8 level (little endian).
   */
  time: 7,
  /** payload: u64 output levels, u64 output enables, one bit per GPIO (little endian). */
  gpio: 8,
  /** Etapa 27.4: a transfer to write-only parts (a display); the server sends no reply. */
  spiPost: 9,
  /** C3.4: a pin of the LEDC. payload: pin, on, u32 period in ns, u32 time high in ns. */
  pwm: 10,
} as const;

export const DEV_STATUS = { ok: 0, nack: 1, unknown: 0xfe } as const;
export const DEV_HEADER = 12;
export const DEV_PAYLOAD_MAX = 4096;

export interface DevRequest {
  readonly op: number;
  readonly bus: number;
  /** Virtual time in µs (the frame carries ns). */
  readonly atUs: number;
  readonly payload: Uint8Array;
}

export interface DevReply {
  readonly status: number;
  readonly payload?: ArrayLike<number>;
  /** Etapa 27.4: GPIO inputs a device drives (an IRQ line) that changed: [pin, level] pairs. */
  readonly pins?: readonly (readonly [number, number])[];
}

/** Splits a byte stream into requests; `rest` is an incomplete frame to keep for the next chunk. */
export function decodeRequests(data: Uint8Array): { requests: DevRequest[]; rest: Uint8Array } {
  const requests: DevRequest[] = [];
  let at = 0;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  while (data.length - at >= DEV_HEADER) {
    const length = view.getUint16(at + 2, true);
    if (length > DEV_PAYLOAD_MAX) throw new Error(`device frame too long: ${length}`);
    if (data.length - at < DEV_HEADER + length) break;
    const ns = view.getBigUint64(at + 4, true);
    requests.push({
      op: data[at] ?? 0,
      bus: data[at + 1] ?? 0,
      atUs: Number(ns) / 1000,
      payload: data.slice(at + DEV_HEADER, at + DEV_HEADER + length),
    });
    at += DEV_HEADER + length;
  }
  return { requests, rest: data.slice(at) };
}

export function encodeRequest(op: number, bus: number, atNs: bigint, payload: ArrayLike<number> = []): Uint8Array {
  const out = new Uint8Array(DEV_HEADER + payload.length);
  const view = new DataView(out.buffer);
  out[0] = op;
  out[1] = bus;
  view.setUint16(2, payload.length, true);
  view.setBigUint64(4, atNs, true);
  out.set(Array.from(payload), DEV_HEADER);
  return out;
}

export function encodeReply(reply: DevReply): Uint8Array {
  const payload = reply.payload ?? [];
  const pins = (reply.pins ?? []).slice(0, 255);
  const out = new Uint8Array(4 + payload.length + 2 * pins.length);
  out[0] = reply.status;
  out[1] = pins.length;
  out[2] = payload.length & 0xff;
  out[3] = (payload.length >> 8) & 0xff;
  out.set(Array.from(payload), 4);
  pins.forEach(([pin, level], i) => out.set([pin & 0xff, level ? 1 : 0], 4 + payload.length + 2 * i));
  return out;
}
