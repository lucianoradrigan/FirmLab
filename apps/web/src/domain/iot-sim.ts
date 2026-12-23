import { type FrameOutcome, type FrameRecord, Medium, type RadioProfile } from "@firmlab/sim-core/rf";
import { channelOf, ESPNOW_BOARDS, ESPNOW_BROADCAST, ESPNOW_MAX_BYTES, type IotLink, type IotNode, type IotState, telemetryTopic, topicMatches } from "./iot";
import { airChannel, AP, budgetOf, byDistance, frameBytes, type Hop, hopsOf, isBroadcast, profileOf } from "./iot-radio";
import { encode, decode, jsonSize } from "./telemetry-codec";

// The browser's simulated network for an IoT project (Etapa 16.6). Pure and deterministic: a
// virtual clock that the page advances (`tick`), a seeded random generator, no timers of its own.
//
// What it models, and what it does not:
// - Sensor nodes are BEHAVIOUR MODELS of an ESP32 running the blocks' examples, not emulated
//   firmware: every `intervalMs` they send a Telemetry message (protobuf, JSON or CSV, the link's
//   format) with a numbered `seq`, as firmlab-mqtt / firmlab-udp / firmlab-tcp would.
// - MQTT goes through a broker with subscriptions (`+` and `#`), QoS 0 and 1 and retained
//   messages: QoS 0 is lost with the link's loss rate or while it is down; QoS 1 is retried until
//   it arrives, and queued by the broker while the subscriber's link is down.
// - UDP loses what the link loses. TCP retransmits a lost segment, and the ones that arrive before it
//   wait at the receiver, so the program always reads them in order (head-of-line blocking); what is
//   sent while the connection is down is lost, with whatever was waiting behind a gap.
// - BLE carries configuration writes and their acks. Its link layer sends a lost packet again at the
//   next connection event, so loss is delay: only a link that is down loses a configuration.
// - ESP-NOW (Etapa 23.5) goes from radio to radio with no router: lost if the two are on different
//   Wi-Fi channels or the frame carries more than 250 bytes; a broadcast reaches every ESP32 on the
//   channel. The sender's send callback ("sendCb") reports the MAC-layer acknowledgement of a
//   unicast frame; a broadcast is never acknowledged, so its callback says nothing about arrival.
// - A link's conditions, by hand: loss (0–1), latency (ms) and down. Nothing else.
// - A link «by distance» (Línea T, T4.5) goes over a shared air instead (sim-core's rf/medium): its
//   frames take time, collide, are lost by signal and are sent again by the RADIO (MAC retries, in
//   ms) before MQTT QoS 1 or TCP send them again (in seconds). Wi-Fi links make two hops, through
//   the access point. BLE has its own air, without collisions.
// There is no Wi-Fi association, and the numbers are teaching numbers, not measurements.

export interface LinkCondition {
  readonly loss: number;
  readonly latencyMs: number;
  readonly down: boolean;
}
export const GOOD_LINK: LinkCondition = { loss: 0, latencyMs: 20, down: false };

export type LogKind = "publish" | "deliver" | "lost" | "retry" | "queued" | "waiting" | "retained" | "down" | "up" | "config" | "ack" | "sendCb" | "radioRetry";
/** Why a frame did not arrive: always one. "queue": the radio had too many waiting for the air. */
export type LossReason = "channel" | "size" | "signal" | "collision" | "queue" | "down";
export interface LogEntry {
  readonly t: number;
  readonly kind: LogKind;
  readonly link: string;
  readonly from: string;
  readonly to: string;
  readonly protocol: IotLink["protocol"];
  readonly topic?: string;
  readonly seq?: number;
  readonly bytes?: number;
  readonly version?: number;
  /** ESP-NOW: what the send callback reports (true: ESP_NOW_SEND_SUCCESS); why a frame was dropped. */
  readonly ok?: boolean;
  readonly reason?: LossReason;
  /** Línea T, T4.6: which try of the radio this is, and the hop's receiver when it is the access point. */
  readonly attempt?: number;
  /** How long a message took, over a link by distance. */
  readonly tookMs?: number;
  /** BLE: the lost packet carried the acknowledgement, not the configuration. */
  readonly ack?: boolean;
  /** TCP: the missing segment this one waits for at the receiver ("waiting"). */
  readonly behind?: number;
}
export interface Sample {
  readonly t: number;
  readonly seq: number;
  readonly celsius: number;
}
/** A frame of a link by distance: on the air, or stopped before it (another channel, too big, link down). */
export interface AirFrame extends Omit<FrameRecord, "outcome"> {
  readonly outcome: FrameOutcome | "channel" | "size" | "down";
}
export interface LinkStats {
  sent: number;
  delivered: number;
  lost: number;
  retries: number;
  /** Línea T, T4.6: frames the radio sent again on its own, apart from the protocol's retries. */
  radioRetries: number;
  /** The time the delivered messages took, added up (links by distance). */
  tookMs: number;
}
const NO_STATS: LinkStats = { sent: 0, delivered: 0, lost: 0, retries: 0, radioRetries: 0, tookMs: 0 };

/** A copy of what the page shows: the network object itself changes in place, a view never does. */
export interface NetworkView {
  readonly now: number;
  readonly log: readonly LogEntry[];
  readonly stats: ReadonlyMap<string, Readonly<LinkStats>>;
  readonly series: ReadonlyMap<string, readonly Sample[]>;
  readonly conditions: ReadonlyMap<string, LinkCondition>;
  readonly acks: ReadonlyMap<string, number>;
  /** Línea T, T4.8: the last frames on the air, with their outcome, of the links by distance. */
  readonly frames: readonly AirFrame[];
}

/** A TCP connection's receiving side: the segments on their way, and those that wait for one of them. */
interface TcpStream {
  readonly missing: Set<number>;
  readonly waiting: Map<number, () => void>;
}

/** One direction of a BLE link: the packets not sent yet, in order, and when the last one arrives. */
interface BleRadio {
  readonly waiting: { readonly what: Partial<LogEntry>; readonly arrive: () => void }[];
  busy: boolean;
  lastAt: number;
  /** By distance: when the first packet waiting was first tried. */
  since?: number;
}

interface Pending {
  at: number;
  run: () => void;
}

/** mulberry32: a small seeded generator, so a run can be repeated exactly in tests. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LOG_SIZE = 300;
/** QoS 1 and TCP: how long the sender waits before it sends again (PUBACK / ACK timeout). */
export const RETRY_MS = 1000;
/**
 * BLE: the time to the next connection event, when the link layer sends a lost packet again.
 * Illustrative: the two devices agree on theirs when they connect.
 */
export const BLE_CONN_INTERVAL_MS = 50;
/** BLE by distance: the link is given up after this long without an acknowledgement. Illustrative. */
export const BLE_SUPERVISION_MS = 1000;
const FRAMES_SIZE = 400;
/** A configuration or its acknowledgement, in bytes: both are about this. */
const CONFIG_BYTES = 16;

/** The temperature a behaviour node reports: a slow wave per node, so the chart has something to show. */
export const modelCelsius = (index: number, t: number): number =>
  Math.round((22 + index * 1.5 + 2 * Math.sin((t / 60_000) * 2 * Math.PI + index)) * 100) / 100;

/** Etapa 17.4: what a sensor node publishes when its data come from a sensor model. */
export type NodeReading = Partial<Record<"temperature_c" | "humidity_pct" | "pressure_hpa" | "acc_z_g", number>>;

export class IotNetwork {
  now = 0;
  readonly log: LogEntry[] = [];
  /** What each gateway received, by the sending node's name. */
  readonly series = new Map<string, Sample[]>();
  readonly stats = new Map<string, LinkStats>();
  /** The configuration version each sensor runs, and the last ack each gateway got. */
  readonly configVersion = new Map<string, number>();
  readonly acks = new Map<string, number>();
  private readonly conditions = new Map<string, LinkCondition>();
  private readonly nextSend = new Map<string, number>();
  private readonly seq = new Map<string, number>();
  private readonly interval = new Map<string, number>();
  private readonly retained = new Map<string, { link: IotLink; payload: Uint8Array; seq: number }>();
  /** QoS 1 messages the broker holds for a subscriber whose link is down. */
  private readonly held = new Map<string, (() => void)[]>();
  private readonly tcp = new Map<string, TcpStream>();
  private readonly ble = new Map<string, BleRadio>();
  private queue: Pending[] = [];
  private readonly rand: () => number;
  private state: IotState;
  private readonly frames: AirFrame[] = [];
  private readonly medium: Medium;
  /** When each message on a link by distance was first sent. */
  private readonly sentAt = new Map<string, number>();
  /** Etapa 17.4: nodes whose data come from a sensor model instead of the made-up wave. */
  private readonly sources = new Map<string, (tMs: number) => NodeReading>();

  constructor(state: IotState, seed = state.radio?.seed ?? 1) {
    this.state = state;
    this.rand = random(seed);
    this.medium = new Medium({
      now: () => this.now,
      at: (delay, run) => this.at(delay, run),
      rand: this.rand,
      rssi: (from, to, profile) => budgetOf(this.state, from, to, profile, 1).rssiDbm,
      onFrame: (f) => this.frame(f),
    });
    for (const l of state.links) {
      this.stats.set(l.id, { ...NO_STATS });
      this.interval.set(l.id, l.intervalMs);
      if (l.protocol !== "ble") this.nextSend.set(l.id, l.intervalMs);
    }
  }

  private node = (id: string | undefined): IotNode | undefined => this.state.nodes.find((n) => n.id === id);
  private name = (id: string | undefined) => this.node(id)?.name ?? "?";
  condition = (link: string): LinkCondition => this.conditions.get(link) ?? GOOD_LINK;

  /** Línea T, T4.7: the same network with its stations somewhere else: what is on its way goes on. */
  move(state: IotState): void {
    this.state = state;
  }
  private frame(f: AirFrame): void {
    this.frames.push(f);
    if (this.frames.length > FRAMES_SIZE) this.frames.splice(0, this.frames.length - FRAMES_SIZE);
  }

  private push(e: Omit<LogEntry, "t">): void {
    this.log.push({ t: this.now, ...e });
    if (this.log.length > LOG_SIZE) this.log.splice(0, this.log.length - LOG_SIZE);
  }
  private at(delay: number, run: () => void): void {
    this.queue.push({ at: this.now + Math.max(0, delay), run });
  }
  private stat(link: string): LinkStats {
    const s = this.stats.get(link) ?? { ...NO_STATS };
    this.stats.set(link, s);
    return s;
  }
  private entry(l: IotLink, kind: LogKind, extra: Partial<LogEntry> = {}): Omit<LogEntry, "t"> {
    return { kind, link: l.id, from: this.name(l.from), to: this.name(l.to), protocol: l.protocol, ...(l.topic ? { topic: l.topic } : {}), ...extra };
  }

  /** What the page renders now, copied (a React render must not read state that changes in place). */
  view(shown = 60): NetworkView {
    return {
      now: this.now,
      log: this.log.slice(-shown),
      stats: new Map([...this.stats].map(([k, v]) => [k, { ...v }])),
      series: new Map([...this.series].map(([k, v]) => [k, [...v]])),
      conditions: new Map(this.state.links.map((l) => [l.id, this.condition(l.id)])),
      acks: new Map(this.acks),
      frames: this.frames.slice(-FRAMES_SIZE),
    };
  }

  /** Change a link's loss, latency or state; going down or up is logged, and up releases what was held. */
  setCondition(link: string, change: Partial<LinkCondition>): void {
    const before = this.condition(link);
    const after = { ...before, ...change };
    this.conditions.set(link, after);
    const l = this.state.links.find((x) => x.id === link);
    if (!l || before.down === after.down) return;
    this.push(this.entry(l, after.down ? "down" : "up"));
    if (!after.down) {
      for (const [topic, r] of this.retained)
        if (l.protocol === "mqtt" && topicMatches(l.filter ?? l.topic ?? "", topic) && r.link.id !== l.id)
          this.arrive(l, r.payload, r.seq, "retained");
      const held = this.held.get(link) ?? [];
      this.held.delete(link);
      for (const run of held) run();
    }
  }

  /** Advance the clock by `ms`: every send that falls due and every arrival on the way. */
  tick(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      const sendAt = Math.min(...[...this.nextSend.values()], Infinity);
      this.queue.sort((a, b) => a.at - b.at);
      const eventAt = this.queue[0]?.at ?? Infinity;
      const next = Math.min(sendAt, eventAt);
      if (next > end) break;
      this.now = next;
      if (eventAt <= sendAt) this.queue.shift()?.run();
      else
        for (const [id, at] of this.nextSend)
          if (at === next) {
            const l = this.state.links.find((x) => x.id === id);
            this.nextSend.set(id, at + (this.interval.get(id) ?? 1000));
            if (l) this.send(l);
          }
    }
    this.now = end;
  }

  /** Etapa 17.4: a node publishes from a sensor model (null: back to the made-up wave). */
  setSource(node: string, source: ((tMs: number) => NodeReading) | null): void {
    if (source) this.sources.set(node, source);
    else this.sources.delete(node);
  }

  hasSource = (node: string): boolean => this.sources.has(node);

  /** What a node measures now: its model's values where it gives them, the usual ones elsewhere. */
  private reading(node: string | undefined): Required<NodeReading> {
    const index = this.state.nodes.filter((n) => n.role === "sensor").findIndex((n) => n.id === node);
    const fromModel = node ? this.sources.get(node)?.(this.now) : undefined;
    const round = (v: number | undefined, d: number) => (v === undefined || !Number.isFinite(v) ? undefined : Math.round(v * 10 ** d) / 10 ** d);
    return {
      temperature_c: round(fromModel?.temperature_c, 2) ?? modelCelsius(Math.max(index, 0), this.now),
      humidity_pct: round(fromModel?.humidity_pct, 1) ?? 45,
      pressure_hpa: round(fromModel?.pressure_hpa, 2) ?? 1013.25,
      acc_z_g: round(fromModel?.acc_z_g, 3) ?? 1,
    };
  }

  private payload(l: IotLink, seq: number): Uint8Array {
    const sender = this.node(l.from);
    const values = {
      node: sender?.name ?? "",
      seq,
      ...this.reading(l.from),
      config_version: this.configVersion.get(l.from) ?? 0,
      time_sent_us: BigInt(Math.round(this.now * 1000)),
    };
    if (l.format === "protobuf") return encode("telemetry", values);
    if (l.format === "json") return new Uint8Array(jsonSize(values));
    return new TextEncoder().encode(`${values.node},${seq},${values.temperature_c}\n`);
  }

  private send(l: IotLink): void {
    const seq = this.seq.get(l.id) ?? 0;
    this.seq.set(l.id, seq + 1);
    const payload = this.payload(l, seq);
    this.stat(l.id).sent++;
    this.push(this.entry(l, "publish", { seq, bytes: payload.length }));
    if (l.protocol === "tcp") this.stream(l.id).missing.add(seq);
    if (byDistance(l)) {
      this.sentAt.set(`${l.id}|${seq}`, this.now);
      // Old ones are done: only the last ones can still be on their way.
      this.sentAt.delete(`${l.id}|${seq - 500}`);
    }
    this.attempt(l, payload, seq);
  }

  /** One try over the link: lost, retried (QoS 1, TCP) or on its way. */
  private attempt(l: IotLink, payload: Uint8Array, seq: number): void {
    if (l.protocol === "espnow") return this.espnow(l, payload, seq);
    const c = this.condition(l.id);
    const reliable = this.reliable(l);
    if (c.down) {
      if (l.protocol === "mqtt" && l.qos === 1) {
        // The node's MQTT client keeps it in its outbox and sends it again on reconnect.
        this.push(this.entry(l, "queued", { seq }));
        this.hold(l.id, () => this.attempt(l, payload, seq));
      } else if (l.protocol === "tcp") this.broken(l, seq);
      else this.lose(l, seq, byDistance(l) ? "down" : undefined);
      return;
    }
    if (byDistance(l)) {
      const [up, down] = hopsOf(l);
      const again = () => this.attempt(l, payload, seq);
      if (up)
        this.overAir(l, up, payload.length, seq, again, () => {
          if (l.protocol === "mqtt") this.broker(l, payload, seq);
          else if (down) this.overAir(l, down, payload.length, seq, again, () => (l.protocol === "tcp" ? this.segment(l, payload, seq) : this.arrive(l, payload, seq, "deliver")));
        });
      return;
    }
    if (this.rand() < c.loss) {
      if (reliable) {
        this.stat(l.id).retries++;
        this.push(this.entry(l, "retry", { seq }));
        this.at(RETRY_MS + c.latencyMs, () => this.attempt(l, payload, seq));
      } else this.lose(l, seq);
      return;
    }
    this.at(c.latencyMs, () => {
      if (l.protocol === "mqtt") this.broker(l, payload, seq);
      else if (l.protocol === "tcp") this.segment(l, payload, seq);
      else this.arrive(l, payload, seq, "deliver");
    });
  }

  private reliable = (l: IotLink): boolean => (l.protocol === "mqtt" && l.qos === 1) || l.protocol === "tcp";

  /** One hop over the shared air, with the radio's own retries. */
  private frameOver(l: IotLink, to: readonly string[], from: string, bytes: number, what: Partial<LogEntry>, done: (outcomes: ReadonlyMap<string, FrameOutcome>) => void): void {
    this.medium.send({
      from,
      to,
      channel: airChannel(this.state, l),
      profile: profileOf(this.state, l),
      bytes: frameBytes(l, bytes),
      broadcast: isBroadcast(l) && what.version === undefined,
      onRetry: (attempt, why) => {
        this.stat(l.id).radioRetries++;
        if (why !== "delivered") this.push(this.entry(l, "radioRetry", { ...what, attempt, reason: why, from: this.station(from), to: this.station(to[0]) }));
      },
      done,
    });
  }
  private station = (id: string | undefined): string => (id === AP ? AP : this.name(id));

  /** A message's hop: once the radio gives up, QoS 1 and TCP send it again a second later (`again`). */
  private overAir(l: IotLink, [from, to]: Hop, bytes: number, seq: number, again: () => void, arrived: () => void): void {
    this.frameOver(l, [to], from, bytes, { seq }, (outcomes) => {
      const outcome = outcomes.get(to) ?? "signal";
      if (outcome === "delivered") arrived();
      else if (this.reliable(l)) {
        this.stat(l.id).retries++;
        this.push(this.entry(l, "retry", { seq, reason: outcome }));
        this.at(RETRY_MS, again);
      } else this.lose(l, seq, outcome);
    });
  }

  private stream(link: string): TcpStream {
    const s = this.tcp.get(link) ?? { missing: new Set<number>(), waiting: new Map<number, () => void>() };
    this.tcp.set(link, s);
    return s;
  }

  /** TCP: a segment reaches the receiver. It is read once every earlier one is; until then it waits. */
  private segment(l: IotLink, payload: Uint8Array, seq: number): void {
    const s = this.stream(l.id);
    s.missing.delete(seq);
    s.waiting.set(seq, () => this.arrive(l, payload, seq, "deliver"));
    const gap = Math.min(...s.missing);
    if (gap < seq) this.push(this.entry(l, "waiting", { seq, behind: gap }));
    for (const [n, read] of [...s.waiting].sort(([a], [b]) => a - b)) {
      if (n > gap) break;
      s.waiting.delete(n);
      read();
    }
  }

  /** TCP: the connection is down for this segment. What waited behind the gap is lost with it. */
  private broken(l: IotLink, seq: number): void {
    const s = this.stream(l.id);
    s.missing.delete(seq);
    const behind = [...s.waiting.keys()].filter((n) => n > seq).sort((a, b) => a - b);
    for (const n of [seq, ...behind]) {
      s.waiting.delete(n);
      this.lose(l, n);
    }
  }

  /**
   * ESP-NOW: one frame, no retries of ours. Unicast: to the peer, acknowledged on the MAC layer, so
   * the send callback reports success only if it arrived. Broadcast: to every ESP32 on the sender's
   * channel; the callback reports success as soon as it is on the air.
   */
  private espnow(l: IotLink, payload: Uint8Array, seq: number): void {
    const c = this.condition(l.id);
    const channel = channelOf(this.node(l.from));
    if (byDistance(l) && payload.length <= ESPNOW_MAX_BYTES) return this.espnowOverAir(l, payload, seq);
    if (payload.length > ESPNOW_MAX_BYTES) {
      if (byDistance(l)) this.stopped(l, payload.length, "size");
      // esp_now_send() refuses it before anything goes on the air.
      this.stat(l.id).lost++;
      this.push(this.entry(l, "lost", { seq, bytes: payload.length, reason: "size" }));
      return;
    }
    const broadcast = l.peer === ESPNOW_BROADCAST;
    // The link's own receiver: the one its numbers count.
    let arrived = false;
    if (channelOf(this.node(l.to)) !== channel) this.push(this.entry(l, "lost", { seq, reason: "channel" }));
    else if (c.down || this.rand() < c.loss) this.push(this.entry(l, "lost", { seq }));
    else {
      arrived = true;
      this.at(c.latencyMs, () => this.arrive(l, payload, seq, "deliver"));
    }
    if (!arrived) this.stat(l.id).lost++;
    // A broadcast is heard by every other ESP32 on the channel as well.
    if (broadcast)
      for (const n of this.state.nodes) {
        if (n.id === l.from || n.id === l.to || !ESPNOW_BOARDS.has(n.board) || channelOf(n) !== channel) continue;
        if (c.down || this.rand() < c.loss) continue;
        this.at(c.latencyMs, () => this.arrive({ ...l, to: n.id }, payload, seq, "deliver", l, false));
      }
    // The callback runs when the radio is done, a few ms after esp_now_send().
    this.at(Math.min(5, c.latencyMs), () => this.push(this.entry(l, "sendCb", { seq, ok: broadcast || arrived })));
  }

  /** A frame that never got to its receiver's air, for the inspector. */
  private stopped(l: IotLink, bytes: number, outcome: "channel" | "size" | "down"): void {
    const profile = profileOf(this.state, l);
    const { rssiDbm, per, airtimeUs } = budgetOf(this.state, l.from, l.to, profile, bytes);
    this.frame({ t: this.now, from: l.from, to: l.to, channel: airChannel(this.state, l), profile: profile.id, bytes, airtimeUs, rssiDbm, per, attempt: 1, outcome });
  }

  /** The same over the shared air: unicast with the radio's retries, a broadcast once for everyone. */
  private espnowOverAir(l: IotLink, payload: Uint8Array, seq: number): void {
    const channel = channelOf(this.node(l.from));
    const broadcast = isBroadcast(l);
    const reachable = channelOf(this.node(l.to)) === channel;
    const down = this.condition(l.id).down;
    if (!reachable || down) {
      const why = down ? "down" : "channel";
      this.stopped(l, payload.length, why);
      this.lose(l, seq, why);
    }
    const others = broadcast ? this.state.nodes.filter((n) => n.id !== l.from && n.id !== l.to && ESPNOW_BOARDS.has(n.board) && channelOf(n) === channel).map((n) => n.id) : [];
    const to = down ? [] : [...(reachable ? [l.to] : []), ...others];
    const callback = (ok: boolean) => this.push(this.entry(l, "sendCb", { seq, ok }));
    if (!to.length) {
      this.at(5, () => callback(broadcast));
      return;
    }
    const heard = (outcomes: ReadonlyMap<string, FrameOutcome>) => {
      for (const [id, outcome] of outcomes)
        if (id !== l.to) {
          if (outcome === "delivered") this.arrive({ ...l, to: id }, payload, seq, "deliver", l, false);
        } else if (outcome === "delivered") this.arrive(l, payload, seq, "deliver");
        else this.lose(l, seq, outcome);
      callback(broadcast || outcomes.get(l.to) === "delivered");
    };
    this.frameOver(l, to, l.from, payload.length, { seq }, heard);
  }

  private hold(link: string, run: () => void): void {
    this.held.set(link, [...(this.held.get(link) ?? []), run]);
  }
  private lose(l: IotLink, seq: number, reason?: LossReason): void {
    this.stat(l.id).lost++;
    this.sentAt.delete(`${l.id}|${seq}`);
    this.push(this.entry(l, "lost", { seq, ...(reason ? { reason } : {}) }));
  }

  /** The broker: keep it if retained, then hand it to every subscription whose filter matches. */
  private broker(l: IotLink, payload: Uint8Array, seq: number): void {
    const topic = l.topic ?? telemetryTopic(this.name(l.from));
    if (l.retain) this.retained.set(topic, { link: l, payload, seq });
    const subscribers = this.state.links.filter(
      (s) => s.protocol === "mqtt" && s.broker === l.broker && topicMatches(s.filter ?? s.topic ?? "", topic),
    );
    // One copy per subscribing node, however many of its filters match (as Mosquitto does).
    const seen = new Set<string>();
    for (const s of subscribers) {
      if (seen.has(s.to)) continue;
      seen.add(s.to);
      const qos = Math.min(l.qos ?? 0, s.qos ?? 0);
      const deliver = () => this.arrive(s.id === l.id ? l : s, payload, seq, "deliver", l);
      if (this.condition(s.id).down) {
        if (qos === 1) {
          this.push(this.entry(s, "queued", { seq, topic }));
          this.hold(s.id, deliver);
        } else this.lose(l, seq, byDistance(s) ? "down" : undefined);
      } else if (byDistance(s)) this.downlink(l, s, qos, payload, seq, deliver);
      else this.at(s.id === l.id ? 0 : this.condition(s.id).latencyMs, deliver);
    }
  }

  /** The broker's copy to a subscriber by distance: with QoS 1 it keeps trying; the losses are the publisher's. */
  private downlink(l: IotLink, s: IotLink, qos: number, payload: Uint8Array, seq: number, deliver: () => void): void {
    const hop = hopsOf(s)[1];
    if (!hop) return;
    this.overAir({ ...l, to: s.to, qos: qos === 1 ? 1 : 0 }, hop, payload.length, seq, () => this.downlink(l, s, qos, payload, seq, deliver), deliver);
  }

  /** It reaches the receiver: counted, logged and, if it is telemetry, stored for the chart. */
  private arrive(l: IotLink, payload: Uint8Array, seq: number, kind: "deliver" | "retained", origin: IotLink = l, count = true): void {
    if (count) this.stat(origin.id).delivered += kind === "deliver" ? 1 : 0;
    const sent = kind === "deliver" ? this.sentAt.get(`${origin.id}|${seq}`) : undefined;
    const took = sent === undefined ? undefined : this.now - sent;
    if (count && took !== undefined) this.stat(origin.id).tookMs += took;
    this.push(this.entry(l, kind, { seq, bytes: payload.length, from: this.name(origin.from), ...(took === undefined ? {} : { tookMs: took }) }));
    // Another node that heard a broadcast: logged, but the chart follows the link's own receiver.
    if (!count) return;
    let celsius: number | undefined;
    if (origin.format === "protobuf") {
      const { values } = decode(payload);
      celsius = Number(values.temperature_c);
    } else if (origin.format === "csv") celsius = Number(new TextDecoder().decode(payload).split(",")[2]);
    else celsius = this.reading(origin.from).temperature_c;
    const key = this.name(origin.from);
    const list = this.series.get(key) ?? [];
    list.push({ t: this.now, seq, celsius: Math.round(celsius * 100) / 100 });
    if (list.length > 600) list.shift();
    this.series.set(key, list);
  }

  /**
   * A gateway sends a sensor a new configuration (version and interval) over the first link
   * between them: the sensor applies it, every link it sends on takes the new interval, and an
   * acknowledgement with the same version comes back. While the link is down it is lost; over BLE,
   * loss only delays it.
   */
  sendConfig(sensor: string, version: number, intervalMs: number): boolean {
    const l = this.state.links.find((x) => x.from === sensor || x.to === sensor);
    if (!l) return false;
    const c = this.condition(l.id);
    const there = { version, from: this.name(l.to === sensor ? l.from : l.to), to: this.name(sensor) };
    this.push(this.entry(l, "config", there));
    if (c.down) {
      this.push(this.entry(l, "lost", { version, to: this.name(sensor) }));
      return true;
    }
    const back = { version, from: there.to, to: there.from };
    this.packet(l, there, () => {
      this.configVersion.set(sensor, version);
      for (const x of this.state.links)
        if (x.from === sensor) {
          this.interval.set(x.id, intervalMs);
          if (x.protocol !== "ble") this.nextSend.set(x.id, this.now + intervalMs);
        }
      this.packet(l, { ...back, ack: true }, () => {
        const ack = encode("configAck", { node: this.name(sensor), version, applied: true });
        this.acks.set(this.name(sensor), version);
        this.push(this.entry(l, "ack", { ...back, bytes: ack.length }));
      });
    });
    return true;
  }

  /**
   * A configuration or its acknowledgement on its way: over BLE through its radio (`radio`), over the
   * other protocols it takes the link's latency.
   */
  private packet(l: IotLink, what: Partial<LogEntry>, arrive: () => void): void {
    if (l.protocol !== "ble") {
      if (byDistance(l)) return this.configOverAir(l, what, arrive);
      this.at(this.condition(l.id).latencyMs, arrive);
      return;
    }
    const key = `${l.id}|${what.ack ? "ack" : "config"}`;
    const r = this.ble.get(key) ?? { waiting: [], busy: false, lastAt: 0 };
    this.ble.set(key, r);
    r.waiting.push({ what, arrive });
    if (!r.busy) this.radio(l, r);
  }

  /**
   * BLE: the first packet of one direction, tried at each connection event until it gets through or
   * the link is down. The next one waits for it: a link layer never swaps two packets, so an older
   * configuration cannot arrive last.
   */
  private radio(l: IotLink, r: BleRadio): void {
    const first = r.waiting[0];
    r.busy = first !== undefined;
    if (!first) return;
    const c = this.condition(l.id);
    if (byDistance(l) && !c.down) return this.bleOverAir(l, r, first);
    if (!c.down && this.rand() < c.loss) {
      this.stat(l.id).retries++;
      this.push(this.entry(l, "retry", first.what));
      this.at(BLE_CONN_INTERVAL_MS, () => this.radio(l, r));
      return;
    }
    r.waiting.shift();
    if (c.down) this.push(this.entry(l, "lost", first.what));
    else {
      r.lastAt = Math.max(r.lastAt, this.now + c.latencyMs);
      this.at(r.lastAt - this.now, first.arrive);
    }
    this.radio(l, r);
  }

  /** BLE by distance: a try at each connection event, until it arrives or the link is given up. */
  private bleOverAir(l: IotLink, r: BleRadio, first: BleRadio["waiting"][number]): void {
    const what = first.what;
    const from = this.state.nodes.find((n) => n.name === what.from)?.id ?? l.from;
    const to = this.state.nodes.find((n) => n.name === what.to)?.id ?? l.to;
    r.since ??= this.now;
    const profile: RadioProfile = profileOf(this.state, l);
    this.medium.send({
      from,
      to: [to],
      // Each link hops over its own channels: two BLE links do not meet here.
      channel: airChannel(this.state, l) - this.state.links.findIndex((x) => x.id === l.id),
      profile,
      bytes: CONFIG_BYTES,
      retries: 0,
      done: (outcomes) => {
        const done = outcomes.get(to) === "delivered";
        if (!done && this.now - (r.since ?? this.now) < BLE_SUPERVISION_MS) {
          this.stat(l.id).radioRetries++;
          this.push(this.entry(l, "retry", { ...what, reason: "signal" }));
          this.at(BLE_CONN_INTERVAL_MS, () => this.radio(l, r));
          return;
        }
        r.waiting.shift();
        r.since = undefined;
        if (done) first.arrive();
        else this.push(this.entry(l, "lost", { ...what, reason: "signal" }));
        this.radio(l, r);
      },
    });
  }

  /** A configuration or its acknowledgement by distance, over the link's hops either way. */
  private configOverAir(l: IotLink, what: Partial<LogEntry>, arrive: () => void): void {
    const id = (name: string | undefined) => this.state.nodes.find((n) => n.name === name)?.id ?? "";
    const from = id(what.from);
    const to = id(what.to);
    const hops: readonly Hop[] = l.protocol === "espnow" ? [[from, to]] : l.protocol === "mqtt" && this.node(l.broker)?.id === from ? [[AP, to]] : [[from, AP], [AP, to]];
    const step = (i: number): void => {
      const hop = hops[i];
      if (!hop) return arrive();
      if (l.protocol === "espnow" && channelOf(this.node(from)) !== channelOf(this.node(to))) return this.push(this.entry(l, "lost", { ...what, reason: "channel" }));
      this.frameOver(l, [hop[1]], hop[0], CONFIG_BYTES, what, (outcomes) => {
        const outcome = outcomes.get(hop[1]) ?? "signal";
        if (outcome === "delivered") step(i + 1);
        else if (this.reliable(l) && !this.condition(l.id).down) {
          this.stat(l.id).retries++;
          this.push(this.entry(l, "retry", { ...what, reason: outcome }));
          this.at(RETRY_MS, () => step(i));
        } else this.push(this.entry(l, "lost", { ...what, reason: outcome === "queue" || outcome === "collision" ? outcome : "signal" }));
      });
    };
    step(0);
  }
}
