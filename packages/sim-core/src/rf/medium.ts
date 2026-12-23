// Línea T, T4.4 and T4.6: the air, shared. Each station sends one frame at a time. A radio that
// listens first (Wi-Fi, ESP-NOW) waits while it hears another on its channel and then a random number
// of slots; two frames on the air at once are both lost at a receiver unless one is much stronger
// (capture). Two stations that cannot hear each other do not know they collide: the hidden node. A
// frame to one receiver is sent again until it is acknowledged or the tries run out.
//
// The clock is the caller's, in ms. Illustrative, and not in any data sheet of the course: the slot
// times (802.11b's, to be checked), the retry limit and the queue. An acknowledgement always arrives.
import { packetErrorRate, type RadioProfile } from "./channel.ts";

export const SLOT_US = 20;
/** A frame that began less than this ago is not noticed yet: two radios that pick the same slot collide. */
export const CCA_US = 15;
export const DIFS_US = 50;
export const CW_MIN = 31;
export const CW_MAX = 1023;
/** SIFS and an acknowledgement at 1 Mbps: 10 + 192 + 14 × 8. */
export const ACK_US = 314;
export const MAC_RETRIES = 7;
/** Frames a radio keeps waiting for the air. */
export const RADIO_QUEUE = 16;

export type FrameOutcome = "delivered" | "signal" | "collision" | "queue";
export interface FrameRecord {
  /** When it went on the air (or was turned away). */
  readonly t: number;
  readonly from: string;
  readonly to: string;
  readonly channel: number;
  readonly profile: RadioProfile["id"];
  readonly bytes: number;
  readonly airtimeUs: number;
  readonly rssiDbm: number;
  readonly per: number;
  /** 1 the first time; more, a radio's retry. */
  readonly attempt: number;
  readonly outcome: FrameOutcome;
}
export interface FrameRequest {
  readonly from: string;
  /** One: acknowledged and sent again. */
  readonly to: readonly string[];
  /** Sent once to everyone, and never acknowledged (as with several receivers). */
  readonly broadcast?: boolean;
  readonly channel: number;
  readonly profile: RadioProfile;
  readonly bytes: number;
  /** Radio retries for a single receiver (MAC_RETRIES by default); 0 for a radio without them. */
  readonly retries?: number;
  readonly onRetry?: (attempt: number, why: FrameOutcome) => void;
  /** Each receiver's outcome, when the radio is done with it. */
  readonly done: (outcomes: ReadonlyMap<string, FrameOutcome>, attempts: number) => void;
}
interface OnAir {
  readonly from: string;
  readonly channel: number;
  readonly profile: RadioProfile;
  readonly start: number;
  /** The end of the frame, and of the acknowledgement that follows it. */
  readonly end: number;
  readonly free: number;
}

export interface MediumDeps {
  now(): number;
  at(delayMs: number, run: () => void): void;
  rand(): number;
  /** The power one station receives from another, in dBm. */
  rssi(from: string, to: string, profile: RadioProfile): number;
  onFrame?(frame: FrameRecord): void;
}

export class Medium {
  private air: OnAir[] = [];
  private readonly waiting = new Map<string, FrameRequest[]>();
  private readonly deps: MediumDeps;

  constructor(deps: MediumDeps) {
    this.deps = deps;
  }

  send(r: FrameRequest): void {
    const queue = this.waiting.get(r.from) ?? [];
    this.waiting.set(r.from, queue);
    if (queue.length >= RADIO_QUEUE) {
      for (const to of r.to) this.record(r, to, 1, "queue");
      // Told apart from the call, as every other outcome.
      this.deps.at(0, () => r.done(new Map(r.to.map((to) => [to, "queue"])), 0));
      return;
    }
    queue.push(r);
    if (queue.length === 1) this.attempt(r, 1);
  }

  private record(r: FrameRequest, to: string, attempt: number, outcome: FrameOutcome, t = this.deps.now()): void {
    if (!this.deps.onFrame) return;
    const rssiDbm = this.deps.rssi(r.from, to, r.profile);
    this.deps.onFrame({
      t,
      from: r.from,
      to,
      channel: r.channel,
      profile: r.profile.id,
      bytes: r.bytes,
      airtimeUs: r.profile.airtimeUs(r.bytes),
      rssiDbm,
      per: packetErrorRate(r.profile, rssiDbm, r.bytes),
      attempt,
      outcome,
    });
  }

  /** The frames this station notices on its channel now, from others. */
  private heard(r: FrameRequest): OnAir[] {
    const now = this.deps.now();
    return this.air.filter(
      (x) =>
        x.channel === r.channel &&
        x.from !== r.from &&
        x.free > now &&
        (now - x.start) * 1000 >= CCA_US &&
        this.deps.rssi(x.from, r.from, x.profile) >= x.profile.sensitivityDbm,
    );
  }

  private attempt(r: FrameRequest, n: number): void {
    if (!r.profile.listens) {
      this.transmit(r, n);
      return;
    }
    const window = Math.min(CW_MAX, (CW_MIN + 1) * 2 ** (n - 1) - 1);
    const slots = Math.floor(this.deps.rand() * (window + 1));
    this.wait(r, n, slots);
  }

  /** DIFS and the backoff on a quiet channel; if someone talks meanwhile, again after they end. */
  private wait(r: FrameRequest, n: number, slots: number): void {
    const { now, at } = this.deps;
    const busy = this.heard(r);
    if (busy.length) {
      at(Math.max(...busy.map((x) => x.free)) - now(), () => this.wait(r, n, slots));
      return;
    }
    const from = now();
    at((DIFS_US + slots * SLOT_US) / 1000, () => {
      const others = this.heard(r);
      if (!others.length) {
        this.transmit(r, n);
        return;
      }
      // The slots counted before the other began are not counted twice.
      const quietUs = (Math.min(...others.map((x) => x.start)) - from) * 1000 - DIFS_US;
      this.wait(r, n, Math.max(0, slots - Math.max(0, Math.floor(quietUs / SLOT_US))));
    });
  }

  private transmit(r: FrameRequest, n: number): void {
    const { now, at } = this.deps;
    const start = now();
    const end = start + r.profile.airtimeUs(r.bytes) / 1000;
    const unicast = r.to.length === 1 && !r.broadcast;
    const acked = unicast && r.profile.listens;
    const mine: OnAir = { from: r.from, channel: r.channel, profile: r.profile, start, end, free: end + (acked ? ACK_US / 1000 : 0) };
    // A frame that ended can still have overlapped one on the air now.
    const oldest = Math.min(start, ...this.air.filter((x) => x.free > start).map((x) => x.start));
    this.air = this.air.filter((x) => x.free > oldest);
    this.air.push(mine);
    at(end - start, () => {
      const outcomes = new Map(r.to.map((to) => [to, this.judge(r, mine, to)] as const));
      for (const [to, outcome] of outcomes) this.record(r, to, n, outcome, start);
      const [only] = [...outcomes.values()];
      if (unicast && only !== undefined && only !== "delivered" && n <= (r.retries ?? MAC_RETRIES)) {
        r.onRetry?.(n + 1, only);
        this.attempt(r, n + 1);
        return;
      }
      at(mine.free - end, () => {
        const queue = this.waiting.get(r.from);
        queue?.shift();
        r.done(outcomes, n);
        const next = queue?.[0];
        if (next) this.attempt(next, 1);
      });
    });
  }

  private judge(r: FrameRequest, mine: OnAir, to: string): FrameOutcome {
    const { rssi, rand } = this.deps;
    const wanted = rssi(r.from, to, r.profile);
    for (const x of this.air) {
      if (x === mine || x.channel !== r.channel || x.start >= mine.end || x.end <= mine.start) continue;
      // A radio cannot listen while it talks.
      if (x.from === to) return "collision";
      const other = rssi(x.from, to, x.profile);
      // Under the noise by more than the capture, it does not matter.
      if (other >= x.profile.sensitivityDbm - r.profile.captureDb && wanted - other < r.profile.captureDb && wanted >= r.profile.sensitivityDbm - 5) return "collision";
    }
    return rand() < packetErrorRate(r.profile, wanted, r.bytes) ? "signal" : "delivered";
  }
}
