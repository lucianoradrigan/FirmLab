// Línea T, T3.9: a teaching model of classical CAN, not an emulation: no controller, no bit timing,
// no propagation. Nodes that want to talk at the same instant, bit by bit on a wired-AND bus:
// arbitration, bit stuffing, the CRC, the acknowledgement, the error frame and the counters that take
// a faulty node off the bus. From the CAN Specification 2.0 (Bosch, 1991), part A, whose sections are
// named beside each rule.

export type CanField = "sof" | "id" | "control" | "data" | "crc" | "ack" | "end";
export interface CanBit {
  /** 0 is dominant and wins; 1 is recessive. */
  readonly level: 0 | 1;
  readonly field: CanField;
  /** Put in after five equal bits so that receivers keep in step (section 5). */
  readonly stuff: boolean;
}
export interface CanNode {
  /** 11 bits: a lower number has more priority. */
  readonly id: number;
  readonly data: readonly number[];
}
/**
 * "hit": one bit of the first frame is disturbed. "broken": the second node reads one of its own bits
 * wrong, every time. "alone": only the first node is connected.
 */
export type CanFault = "none" | "hit" | "broken" | "alone";
export interface CanSetup {
  readonly nodes: readonly CanNode[];
  readonly bitrate: number;
  readonly fault: CanFault;
}
export type CanState = "active" | "passive" | "off";
export interface CanCounters {
  readonly tec: number;
  readonly rec: number;
  readonly state: CanState;
}
export interface CanAttempt {
  /** In bits, from the first start of frame. */
  readonly at: number;
  readonly bits: number;
  readonly contenders: readonly number[];
  /** Who was still talking at the end of the arbitration: more than one if they share an identifier. */
  readonly winners: readonly number[];
  readonly lost: readonly { readonly node: number; readonly bit: number }[];
  readonly bus: readonly CanBit[];
  /** Each contender's own levels, up to where it stopped. */
  readonly sent: Readonly<Record<number, readonly (0 | 1)[]>>;
  readonly outcome: "ok" | "bit" | "ack";
  /** The nodes whose message went out in this frame. */
  readonly delivered: readonly number[];
  /** Every node's counters after it. */
  readonly counters: readonly CanCounters[];
}
export interface CanResult {
  readonly attempts: readonly CanAttempt[];
  readonly counters: readonly CanCounters[];
  readonly delivered: readonly number[];
  readonly bitUs: number;
}

/** The CRC of 3.1.1: x15+x14+x10+x8+x7+x4+x3+1. */
export function canCrc(bits: readonly (0 | 1)[]): number {
  let crc = 0;
  for (const b of bits) {
    const next = b ^ ((crc >> 14) & 1);
    crc = (crc << 1) & 0x7fff;
    if (next) crc ^= 0x4599;
  }
  return crc;
}

const msb = (value: number, n: number): (0 | 1)[] => Array.from({ length: n }, (_, i) => ((value >> (n - 1 - i)) & 1) as 0 | 1);

/** A data frame with an 11-bit identifier, as its sender puts it on the bus (3.1.1). */
export function canFrame(node: CanNode): readonly CanBit[] {
  const plain: { level: 0 | 1; field: CanField }[] = [];
  const put = (field: CanField, bits: readonly (0 | 1)[]) => plain.push(...bits.map((level) => ({ level, field })));
  put("sof", [0]);
  // The RTR bit belongs to the arbitration: 0 in a data frame.
  put("id", [...msb(node.id & 0x7ff, 11), 0]);
  put("control", [0, 0, ...msb(node.data.length, 4)]);
  for (const b of node.data) put("data", msb(b, 8));
  put("crc", msb(canCrc(plain.map((b) => b.level)), 15));
  const out: CanBit[] = [];
  let run = 0;
  let last: 0 | 1 | null = null;
  for (const b of plain) {
    run = b.level === last ? run + 1 : 1;
    last = b.level;
    out.push({ ...b, stuff: false });
    if (run === 5) {
      last = b.level ? 0 : 1;
      run = 1;
      out.push({ level: last, field: b.field, stuff: true });
    }
  }
  const fixed = (field: CanField, n: number) => Array.from({ length: n }, (): CanBit => ({ level: 1, field, stuff: false }));
  return [...out, ...fixed("crc", 1), ...fixed("ack", 2), ...fixed("end", 7)];
}

const INTERMISSION = 3;
const FLAG = 6;
const DELIMITER = 8;
/** A node alone would try forever (7, note on start-up). */
const MAX_ATTEMPTS = 40;
const ALONE_ATTEMPTS = 20;

const stateOf = (tec: number, rec: number): CanState => (tec >= 256 ? "off" : tec >= 128 || rec >= 128 ? "passive" : "active");

/** All the nodes ask for the bus at once, and each sends one message. */
export function can(setup: CanSetup): CanResult {
  const online = setup.fault === "alone" ? [0] : setup.nodes.map((_, i) => i);
  const frames = setup.nodes.map(canFrame);
  const c = setup.nodes.map(() => ({ tec: 0, rec: 0 }));
  const state = (i: number) => stateOf(c[i]?.tec ?? 0, c[i]?.rec ?? 0);
  const bump = (i: number, key: "tec" | "rec", by: number) => {
    const n = c[i];
    if (n) n[key] = Math.max(0, n[key] + by);
  };
  const attempts: CanAttempt[] = [];
  const delivered: number[] = [];
  let pending = [...online];
  let waits: readonly number[] = [];
  let at = 0;
  const limit = setup.fault === "alone" ? ALONE_ATTEMPTS : MAX_ATTEMPTS;
  while (pending.length > 0 && attempts.length < limit) {
    // An error-passive node that has just sent waits 8 bits more: the others go first (3.1.5).
    const free = pending.filter((i) => !waits.includes(i));
    const contenders = free.length > 0 ? free : pending;
    if (free.length === 0) at += DELIMITER;
    let tx = [...contenders];
    let winners: readonly number[] = [];
    const lost: { node: number; bit: number }[] = [];
    const bus: CanBit[] = [];
    const sent: Record<number, (0 | 1)[]> = Object.fromEntries(contenders.map((i) => [i, []]));
    let outcome: CanAttempt["outcome"] = "ok";
    let failed: number[] = [];
    const length = frames[contenders[0] as number]?.length ?? 0;
    for (let k = 0; tx.length > 0 && k < Math.max(length, ...tx.map((i) => frames[i]?.length ?? 0)); k++) {
      const own = (i: number): CanBit => frames[i]?.[k] ?? { level: 1, field: "end", stuff: false };
      const first = own(tx[0] as number);
      let level: 0 | 1 = tx.some((i) => own(i).level === 0) ? 0 : 1;
      // Whoever received it well answers with a dominant bit in the ACK slot (3.1.1).
      const slot = first.field === "ack" && bus.at(-1)?.field !== "ack";
      if (slot && online.some((i) => !tx.includes(i) && state(i) !== "off")) level = 0;
      const data = first.field === "data" && bus.at(-1)?.field !== "data";
      if (first.field !== "sof" && first.field !== "id" && winners.length === 0) winners = [...tx];
      if (data && setup.fault === "hit" && attempts.length === 0) level = level ? 0 : 1;
      for (const i of tx) sent[i]?.push(own(i).level);
      bus.push({ ...first, level });
      if (slot) {
        if (level === 1) {
          outcome = "ack";
          failed = [...tx];
          break;
        }
        continue;
      }
      const wrong = tx.filter((i) => own(i).level !== level || (data && setup.fault === "broken" && i === 1));
      if (wrong.length === 0) continue;
      if (first.field === "id") {
        for (const node of wrong) lost.push({ node, bit: k });
        tx = tx.filter((i) => !wrong.includes(i));
        continue;
      }
      // A bit error (6.1). An error-passive node only drops out: its flag does not disturb who goes on (7).
      const quiet = tx.length > wrong.length && wrong.every((i) => state(i) === "passive");
      if (quiet) {
        for (const i of wrong) bump(i, "tec", 8);
        tx = tx.filter((i) => !wrong.includes(i));
        continue;
      }
      outcome = "bit";
      failed = [...tx];
      break;
    }
    const others = online.filter((i) => !contenders.includes(i) || !(outcome === "ok" ? tx : failed).includes(i)).filter((i) => state(i) !== "off");
    let bits = bus.length;
    if (outcome === "ok") {
      for (const i of tx) bump(i, "tec", -1);
      for (const i of others) bump(i, "rec", -1);
      delivered.push(...tx);
      pending = pending.filter((i) => !tx.includes(i));
    } else {
      // The flag, the others' flags after it (six equal bits break the stuffing rule), and 8 recessive bits (3.1.3).
      bits += FLAG + (others.length > 0 ? FLAG : 0) + DELIMITER;
      // Rule 3 and its exception 1: without an ACK, an error-passive node counts no more.
      for (const i of failed) if (outcome !== "ack" || state(i) === "active") bump(i, "tec", 8);
      for (const i of others) bump(i, "rec", 1);
      pending = pending.filter((i) => state(i) !== "off");
    }
    const senders = winners;
    waits = senders.filter((i) => state(i) === "passive");
    attempts.push({
      at,
      bits,
      contenders,
      winners,
      lost,
      bus,
      sent,
      outcome,
      delivered: outcome === "ok" ? tx : [],
      counters: c.map((n, i) => ({ ...n, state: state(i) })),
    });
    at += bits + INTERMISSION;
  }
  return { attempts, counters: c.map((n, i) => ({ ...n, state: state(i) })), delivered, bitUs: 1e6 / setup.bitrate };
}
