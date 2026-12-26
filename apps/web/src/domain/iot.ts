import * as z from "zod/mini";

// IoT projects (Etapa 16.6): the network side of an integration project. A project's `boards` say
// which kinds of board it uses; its IoT nodes are the boards on the network, one per physical
// board (two ESP32-S3 are two nodes of the same kind), plus a virtual broker that only exists in
// the browser. Links say who sends what to whom, with the parameters the blocks take: an MQTT
// topic, QoS and retain; a UDP or TCP port; a BLE service and characteristic; the message format
// and the interval. Pure: no React, no storage, no clock. The network simulation is iot-sim.ts.

export const NODE_ROLES = ["sensor", "gateway", "broker"] as const;
export type NodeRole = (typeof NODE_ROLES)[number];

export const PROTOCOLS = ["mqtt", "udp", "tcp", "ble", "espnow"] as const;
export type Protocol = (typeof PROTOCOLS)[number];

export const FORMATS = ["protobuf", "json", "csv"] as const;
export type MessageFormat = (typeof FORMATS)[number];

/** The board id of the browser's own broker: not a board pack, never on the bench. */
export const VIRTUAL_BROKER = "virtual-broker";

const Node = z.object({
  id: z.string(),
  /** A board pack id, or VIRTUAL_BROKER. */
  board: z.string(),
  role: z.enum(NODE_ROLES),
  /** The node's name on the network: the MQTT client id and the `node` of its telemetry. */
  name: z.string(),
  /** Blocks of the library (packs/blocks/<id>) added to this node. */
  blocks: z.array(z.string()),
  /** Etapa 23.5: the Wi-Fi channel its radio is on (ESP-NOW only reaches a peer on the same one). */
  channel: z.optional(z.number()),
  /** Línea T, T4.5: its place on the radio map, in metres. Without one, a default by its order. */
  x: z.optional(z.number()),
  y: z.optional(z.number()),
});

const Link = z.object({
  id: z.string(),
  /** The sending node (MQTT: the publisher). */
  from: z.string(),
  /** The receiving node (MQTT: the subscriber). */
  to: z.string(),
  protocol: z.enum(PROTOCOLS),
  /** MQTT: the broker node that carries it, the topic published, the subscriber's filter. */
  broker: z.optional(z.string()),
  topic: z.optional(z.string()),
  filter: z.optional(z.string()),
  qos: z.optional(z.union([z.literal(0), z.literal(1)])),
  retain: z.optional(z.boolean()),
  /** UDP and TCP: the receiver's port. */
  port: z.optional(z.number()),
  /** BLE: the GATT service and the characteristic written. */
  service: z.optional(z.string()),
  characteristic: z.optional(z.string()),
  /** ESP-NOW: the receiver's MAC (a made-up, locally administered one) or the broadcast address. */
  peer: z.optional(z.string()),
  format: z.enum(FORMATS),
  /** How often the sender sends, in ms. */
  intervalMs: z.number(),
  /** Línea T, T4.5: "distance" takes its losses from the radio map; without it, by hand, as always. */
  reach: z.optional(z.literal("distance")),
});

/** Línea T, T4.5: where the network is. Every field but the environment has a default (iot-radio.ts). */
const Radio = z.object({
  env: z.string(),
  /** The environment's numbers, when they are not its usual ones. */
  n: z.optional(z.number()),
  sigmaDb: z.optional(z.number()),
  extraLossDb: z.optional(z.number()),
  /** The access point: its place and its Wi-Fi channel. */
  ap: z.optional(z.object({ x: z.number(), y: z.number(), channel: z.optional(z.number()) })),
  wifi: z.optional(z.enum(["wifi-b-1m", "wifi-n-mcs7"])),
  ble: z.optional(z.enum(["ble-1m", "ble-coded-125k"])),
  seed: z.optional(z.number()),
});

export const IotStateSchema = z.object({ nodes: z.array(Node), links: z.array(Link), radio: z.optional(Radio) });

export type IotNode = z.infer<typeof Node>;
export type IotLink = z.infer<typeof Link>;
export type IotRadio = z.infer<typeof Radio>;
export type IotState = z.infer<typeof IotStateSchema>;

/** The firmlab-ble-config block's service and its config characteristic (packs/blocks). */
export const BLE_CONFIG_SERVICE = "6f3e0001-8c2b-4b7e-9a51-3d2f6c1b7a90";
export const BLE_CONFIG_CHAR = "6f3e0002-8c2b-4b7e-9a51-3d2f6c1b7a90";

/** The port each protocol uses by default (the udp-tcp-receiver block's, and MQTT's own). */
export const DEFAULT_PORT: Readonly<Record<Protocol, number | undefined>> = { mqtt: 1883, udp: 5005, tcp: 5006, ble: undefined, espnow: undefined };

// ESP-NOW (Etapa 23.5), as Espressif's ESP-IDF guide (api-reference/network/esp_now) describes it:
// frames between ESP32s without an access point, to a paired MAC or to the broadcast address (which
// must be added as a peer too), up to 250 bytes of data per frame in v1.0 (1470 in v2.0, which a
// v1.0 receiver drops), and only between radios on the same Wi-Fi channel. The send callback says
// whether the frame was received on the MAC layer, not whether the application got it.

/** The boards with an ESP32 radio: the only ones that speak ESP-NOW. */
export const ESPNOW_BOARDS: ReadonlySet<string> = new Set(["esp32-s3-devkitc1", "esp32-s3-wroom-1", "im-v2"]);
/** Data per frame that every ESP-NOW version accepts (ESP_NOW_MAX_DATA_LEN, v1.0). */
export const ESPNOW_MAX_BYTES = 250;
export const ESPNOW_BROADCAST = "ff:ff:ff:ff:ff:ff";
/** The channel a node is on when the project does not say (the examples' ESPNOW_CHANNEL). */
export const DEFAULT_CHANNEL = 1;
export const channelOf = (n: IotNode | undefined): number => n?.channel ?? DEFAULT_CHANNEL;
/**
 * A node's MAC in the simulation: made up and locally administered (02:…), by its place in the
 * project. A real board's MAC is never written in a project or a lab.
 */
export function fakeMac(s: IotState, node: string): string {
  const i = Math.max(0, s.nodes.findIndex((n) => n.id === node)) + 1;
  return `02:00:00:00:00:${i.toString(16).padStart(2, "0")}`;
}
const MAC = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i;

export const telemetryTopic = (node: string) => `firmlab/${node}/telemetria`;

/**
 * Does an MQTT topic match a subscription filter? `+` is one level, `#` the rest (and the parent
 * level itself), as in MQTT 3.1.1 §4.7; topics starting with `$` are not matched by a leading
 * wildcard. The same rules as the firmlab-mqtt block (firmlab_mqtt_topic.c).
 */
export function topicMatches(filter: string, topic: string): boolean {
  if (!validFilter(filter) || !validTopic(topic)) return false;
  if (topic.startsWith("$") && (filter.startsWith("+") || filter.startsWith("#"))) return false;
  const f = filter.split("/");
  const t = topic.split("/");
  for (let i = 0; i < f.length; i++) {
    if (f[i] === "#") return true;
    if (i >= t.length) return false;
    if (f[i] !== "+" && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

/** A topic one publishes to: not empty, no wildcards, no NUL. */
export const validTopic = (topic: string): boolean => topic.length > 0 && !/[+#\0]/.test(topic);

/** A subscription filter: `+` alone in its level, `#` alone and last. */
export function validFilter(filter: string): boolean {
  if (filter.length === 0 || filter.includes("\0")) return false;
  const levels = filter.split("/");
  return levels.every((l, i) => {
    if (l.includes("#")) return l === "#" && i === levels.length - 1;
    if (l.includes("+")) return l === "+";
    return true;
  });
}

const UUID128 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type IotWarning =
  | { readonly kind: "unknownNode"; readonly link: string }
  | { readonly kind: "selfLink"; readonly link: string }
  | { readonly kind: "noBroker"; readonly link: string }
  | { readonly kind: "brokerEndpoint"; readonly link: string }
  | { readonly kind: "badTopic"; readonly link: string }
  | { readonly kind: "badFilter"; readonly link: string }
  | { readonly kind: "filterMismatch"; readonly link: string }
  | { readonly kind: "badPort"; readonly link: string }
  | { readonly kind: "badUuid"; readonly link: string }
  | { readonly kind: "fastInterval"; readonly link: string }
  | { readonly kind: "formatSize"; readonly link: string }
  | { readonly kind: "notEsp32"; readonly link: string }
  | { readonly kind: "badMac"; readonly link: string }
  | { readonly kind: "channelMismatch"; readonly link: string; readonly from: number; readonly to: number }
  | { readonly kind: "espnowSize"; readonly link: string }
  | { readonly kind: "duplicateName"; readonly node: string }
  | { readonly kind: "silentSensor"; readonly node: string }
  | { readonly kind: "idleGateway"; readonly node: string }
  | { readonly kind: "unusedBroker"; readonly node: string };

/** The shortest interval a node may send at: below it, the radio and the broker are the bottleneck. */
export const MIN_INTERVAL_MS = 100;

/**
 * What is wrong with an IoT state, before anything runs: links to nodes that are not there, an
 * MQTT link without a broker or whose filter does not match its topic, ports out of range, BLE
 * UUIDs that are not 128-bit, intervals too short, CSV over BLE (too big for one write), repeated
 * names, sensors that send nothing, gateways that receive nothing, brokers nobody uses.
 */
export function checkIot(s: IotState): IotWarning[] {
  const out: IotWarning[] = [];
  const byId = new Map(s.nodes.map((n) => [n.id, n]));
  for (const l of s.links) {
    const from = byId.get(l.from);
    const to = byId.get(l.to);
    const link = l.id;
    if (!from || !to) {
      out.push({ kind: "unknownNode", link });
      continue;
    }
    if (l.from === l.to) out.push({ kind: "selfLink", link });
    if (from.role === "broker" || to.role === "broker") out.push({ kind: "brokerEndpoint", link });
    if (l.protocol === "mqtt") {
      if (byId.get(l.broker ?? "")?.role !== "broker") out.push({ kind: "noBroker", link });
      const topic = l.topic ?? "";
      const filter = l.filter ?? topic;
      if (!validTopic(topic)) out.push({ kind: "badTopic", link });
      else if (!validFilter(filter)) out.push({ kind: "badFilter", link });
      else if (!topicMatches(filter, topic)) out.push({ kind: "filterMismatch", link });
    }
    if ((l.protocol === "udp" || l.protocol === "tcp") && !(Number.isInteger(l.port) && (l.port ?? 0) >= 1 && (l.port ?? 0) <= 65535))
      out.push({ kind: "badPort", link });
    if (l.protocol === "ble") {
      if (!UUID128.test(l.service ?? "") || !UUID128.test(l.characteristic ?? "")) out.push({ kind: "badUuid", link });
      if (l.format === "csv") out.push({ kind: "formatSize", link });
    }
    if (l.protocol === "espnow") {
      if (!ESPNOW_BOARDS.has(from.board) || !ESPNOW_BOARDS.has(to.board)) out.push({ kind: "notEsp32", link });
      if (!MAC.test(l.peer ?? "")) out.push({ kind: "badMac", link });
      if (channelOf(from) !== channelOf(to)) out.push({ kind: "channelMismatch", link, from: channelOf(from), to: channelOf(to) });
      // A JSON telemetry message is about 170 bytes: under the limit, but not by much.
      if (l.format === "json") out.push({ kind: "espnowSize", link });
    }
    if (!(l.intervalMs >= MIN_INTERVAL_MS)) out.push({ kind: "fastInterval", link });
  }
  const seen = new Set<string>();
  for (const n of s.nodes) {
    if (seen.has(n.name)) out.push({ kind: "duplicateName", node: n.id });
    seen.add(n.name);
    if (n.role === "sensor" && !s.links.some((l) => l.from === n.id)) out.push({ kind: "silentSensor", node: n.id });
    if (n.role === "gateway" && !s.links.some((l) => l.to === n.id)) out.push({ kind: "idleGateway", node: n.id });
    if (n.role === "broker" && !s.links.some((l) => l.broker === n.id)) out.push({ kind: "unusedBroker", node: n.id });
  }
  return out;
}

/** A link with the defaults of its protocol: what "add a link" makes. */
export function newLink(id: string, from: IotNode, to: IotNode, protocol: Protocol, broker?: IotNode, peer?: string): IotLink {
  const base = { id, from: from.id, to: to.id, protocol, format: "protobuf" as const, intervalMs: 1000 };
  switch (protocol) {
    case "mqtt":
      return { ...base, broker: broker?.id, topic: telemetryTopic(from.name), filter: "firmlab/+/telemetria", qos: 1, retain: false };
    case "udp":
    case "tcp":
      return { ...base, port: DEFAULT_PORT[protocol] };
    case "ble":
      return { ...base, service: BLE_CONFIG_SERVICE, characteristic: BLE_CONFIG_CHAR, intervalMs: 5000 };
    case "espnow":
      return { ...base, peer: peer ?? ESPNOW_BROADCAST };
  }
}

/** A node's next free name for its role: "nodo-1", "nodo-2"…, "gateway", "broker". */
export function nextName(s: IotState, role: NodeRole): string {
  const base = role === "sensor" ? "nodo" : role;
  const taken = new Set(s.nodes.map((n) => n.name));
  if (role !== "sensor" && !taken.has(base)) return base;
  for (let i = 1; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

/** Add a block of the library to a node, once. */
export const addBlock = (s: IotState, node: string, block: string): IotState => ({
  ...s,
  nodes: s.nodes.map((n) => (n.id === node && !n.blocks.includes(block) ? { ...n, blocks: [...n.blocks, block] } : n)),
});

/** Remove a node and every link that touches it or goes through it. */
export const removeNode = (s: IotState, node: string): IotState => ({
  ...s,
  nodes: s.nodes.filter((n) => n.id !== node),
  links: s.links.filter((l) => l.from !== node && l.to !== node && l.broker !== node),
});

/** For the tutor and the exported file: the network in a few plain lines. */
export function describeIot(s: IotState): string {
  const name = (id: string | undefined) => s.nodes.find((n) => n.id === id)?.name ?? "?";
  const nodes = s.nodes.map(
    (n) => `- ${n.name}: ${n.role} on ${n.board === VIRTUAL_BROKER ? "the browser's virtual broker" : n.board}${n.blocks.length ? `, blocks ${n.blocks.join(", ")}` : ""}`,
  );
  const links = s.links.map((l) => {
    const how =
      l.protocol === "mqtt"
        ? `MQTT via ${name(l.broker)}, topic ${l.topic ?? ""}${l.filter && l.filter !== l.topic ? ` (filter ${l.filter})` : ""}, QoS ${l.qos ?? 0}${l.retain ? ", retained" : ""}`
        : l.protocol === "ble"
          ? `BLE service ${l.service ?? ""}, characteristic ${l.characteristic ?? ""}`
          : l.protocol === "espnow"
            ? `ESP-NOW to ${l.peer === ESPNOW_BROADCAST ? "broadcast" : (l.peer ?? "")}, channel ${channelOf(s.nodes.find((n) => n.id === l.from))}`
            : `${l.protocol.toUpperCase()} port ${l.port ?? ""}`;
    return `- ${name(l.from)} → ${name(l.to)}: ${how}, ${l.format}, every ${l.intervalMs} ms`;
  });
  return ["IoT nodes:", ...nodes, "IoT links:", ...links].join("\n");
}
