// The telemetry-proto messages in TypeScript, for the browser's simulated network (Etapa 16.6):
// [packet type (1 byte)][protobuf], proto3 rules (zeros are not written). The same bytes as the C
// codec (packs/blocks/telemetry-proto) and the Python one (telemetry-codec): telemetry-codec.test.ts
// checks them against the blocks' golden vectors (telemetry-proto/test/golden.txt).

export const PACKET = { telemetry: 1, configAck: 3, config: 8 } as const;
export type PacketName = keyof typeof PACKET;

type Kind = "string" | "uint32" | "float" | "fixed64" | "bool";
const FIELDS: Readonly<Record<PacketName, readonly (readonly [number, string, Kind])[]>> = {
  telemetry: [
    [1, "node", "string"],
    [2, "seq", "uint32"],
    [3, "temperature_c", "float"],
    [4, "humidity_pct", "float"],
    [5, "pressure_hpa", "float"],
    [6, "acc_x_g", "float"],
    [7, "acc_y_g", "float"],
    [8, "acc_z_g", "float"],
    [9, "config_version", "uint32"],
    [15, "time_sent_us", "fixed64"],
  ],
  configAck: [
    [1, "node", "string"],
    [2, "version", "uint32"],
    [3, "applied", "bool"],
  ],
  config: [
    [1, "version", "uint32"],
    [2, "protocol", "uint32"],
    [3, "send_interval_ms", "uint32"],
    [4, "sleep_s", "uint32"],
    [5, "window", "uint32"],
    [6, "topic", "string"],
  ],
};
const WIRE: Readonly<Record<Kind, number>> = { uint32: 0, bool: 0, fixed64: 1, string: 2, float: 5 };

/** A message's values by field name: strings, numbers (fixed64 as bigint) and booleans. */
export type Values = Readonly<Record<string, string | number | bigint | boolean>>;

const isDefault = (v: Values[string] | undefined) =>
  v === undefined || v === "" || v === 0 || v === 0n || v === false;

function varint(out: number[], value: number | bigint): void {
  let v = BigInt(value);
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
}

export function encode(type: PacketName, values: Values): Uint8Array {
  const out: number[] = [PACKET[type]];
  for (const [number, name, kind] of FIELDS[type]) {
    const v = values[name];
    if (isDefault(v)) continue;
    varint(out, (number << 3) | WIRE[kind]);
    if (kind === "uint32") varint(out, Number(v) >>> 0);
    else if (kind === "bool") out.push(1);
    else if (kind === "float") {
      const b = new DataView(new ArrayBuffer(4));
      b.setFloat32(0, Number(v), true);
      out.push(...new Uint8Array(b.buffer));
    } else if (kind === "fixed64") {
      const b = new DataView(new ArrayBuffer(8));
      b.setBigUint64(0, BigInt(v as number | bigint), true);
      out.push(...new Uint8Array(b.buffer));
    } else {
      const raw = new TextEncoder().encode(String(v));
      varint(out, raw.length);
      out.push(...raw);
    }
  }
  return Uint8Array.from(out);
}

function readVarint(data: Uint8Array, at: number): [bigint, number] {
  let value = 0n;
  let shift = 0n;
  for (let pos = at; pos < data.length && shift <= 63n; pos++) {
    const byte = data[pos] ?? 0;
    value |= BigInt(byte & 0x7f) << shift;
    if (!(byte & 0x80)) return [value, pos + 1];
    shift += 7n;
  }
  throw new Error("truncated varint");
}

/** A packet back to its type and values (absent fields at their default); throws on bad bytes. */
export function decode(data: Uint8Array): { type: PacketName; values: Record<string, string | number | bigint | boolean> } {
  const type = (Object.keys(PACKET) as PacketName[]).find((k) => PACKET[k] === data[0]);
  if (!type) throw new Error("unknown packet type");
  const values: Record<string, string | number | bigint | boolean> = {};
  for (const [, name, kind] of FIELDS[type]) values[name] = kind === "string" ? "" : kind === "bool" ? false : kind === "fixed64" ? 0n : 0;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let pos = 1;
  while (pos < data.length) {
    const [key, next] = readVarint(data, pos);
    pos = next;
    const number = Number(key >> 3n);
    const wire = Number(key & 7n);
    const field = FIELDS[type].find(([n]) => n === number);
    let raw: bigint | number | Uint8Array;
    if (wire === 0) [raw, pos] = readVarint(data, pos);
    else if (wire === 1) {
      if (pos + 8 > data.length) throw new Error("truncated packet");
      raw = view.getBigUint64(pos, true);
      pos += 8;
    } else if (wire === 5) {
      if (pos + 4 > data.length) throw new Error("truncated packet");
      raw = view.getFloat32(pos, true);
      pos += 4;
    } else if (wire === 2) {
      const [len, after] = readVarint(data, pos);
      raw = data.slice(after, after + Number(len));
      pos = after + Number(len);
      if (pos > data.length) throw new Error("truncated packet");
    } else throw new Error(`wire type ${wire}`);
    if (!field || WIRE[field[2]] !== wire) continue;
    const [, name, kind] = field;
    if (kind === "uint32") values[name] = Number(BigInt(raw as bigint) & 0xffffffffn);
    else if (kind === "bool") values[name] = raw !== 0n;
    else if (kind === "string") values[name] = new TextDecoder().decode(raw as Uint8Array);
    else values[name] = raw as number | bigint;
  }
  return { type, values };
}

/** The same values as the most compact JSON: what the protobuf-vs-JSON lab compares. */
export const jsonSize = (values: Values): number =>
  new TextEncoder().encode(JSON.stringify(values, (_k, v: unknown) => (typeof v === "bigint" ? Number(v) : v))).length;
