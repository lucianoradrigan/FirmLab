import { type Environment, environment, type LinkBudget, linkBudget, PROFILES, type RadioProfile, shadowDb } from "@firmlab/sim-core/rf";
import { channelOf, DEFAULT_CHANNEL, ESPNOW_BROADCAST, type IotLink, type IotRadio, type IotState } from "./iot";

// Línea T, T4.5: the radio side of an IoT network, from its map. A link «by distance» takes its
// losses from where its ends are: one hop for ESP-NOW and BLE, and two through the access point for
// Wi-Fi (the browser's broker hangs from the access point by cable). The environments are typical
// and the curve is illustrative: teaching numbers, not measurements. Pure.

/** The access point's station: not a node of the project. */
export const AP = "ap";
export const DEFAULT_RADIO: IotRadio = { env: "indoor" };
export interface Place {
  readonly x: number;
  readonly y: number;
}

/** Where a station is, in metres: a node without a place goes on a ring around the access point. */
export function placeOf(s: IotState, station: string): Place {
  if (station === AP) return s.radio?.ap ?? { x: 0, y: 0 };
  const i = s.nodes.findIndex((n) => n.id === station);
  const n = s.nodes[i];
  const angle = (i * 2 * Math.PI) / Math.max(1, s.nodes.length);
  const round = (v: number) => Math.round(v * 10) / 10 + 0;
  return { x: n?.x ?? round(6 * Math.cos(angle)), y: n?.y ?? round(6 * Math.sin(angle)) };
}
export const distanceOf = (s: IotState, a: string, b: string): number => {
  const p = placeOf(s, a);
  const q = placeOf(s, b);
  return Math.hypot(p.x - q.x, p.y - q.y);
};

export function environmentOf(s: IotState): Environment {
  const r = s.radio ?? DEFAULT_RADIO;
  const e = environment(r.env);
  return { id: e.id, n: r.n ?? e.n, sigmaDb: r.sigmaDb ?? e.sigmaDb, extraLossDb: r.extraLossDb ?? e.extraLossDb };
}

export const byDistance = (l: IotLink): boolean => l.reach === "distance";

export function profileOf(s: IotState, l: IotLink): RadioProfile {
  if (l.protocol === "espnow") return PROFILES["espnow-1m"];
  if (l.protocol === "ble") return PROFILES[s.radio?.ble ?? "ble-1m"];
  return PROFILES[s.radio?.wifi ?? "wifi-b-1m"];
}

/** The Wi-Fi channel a link's frames go on. BLE hops between its own (−1: apart from Wi-Fi). */
export function airChannel(s: IotState, l: IotLink): number {
  if (l.protocol === "ble") return -1;
  if (l.protocol === "espnow") return channelOf(s.nodes.find((n) => n.id === l.from));
  return s.radio?.ap?.channel ?? DEFAULT_CHANNEL;
}

export type Hop = readonly [from: string, to: string];
export const hopsOf = (l: IotLink): readonly Hop[] => (l.protocol === "espnow" || l.protocol === "ble" ? [[l.from, l.to]] : [[l.from, AP], [AP, l.to]]);

/** The bytes a radio carries for a message: MQTT adds its header and topic, TCP 12 more than UDP. */
export function frameBytes(l: IotLink, payload: number): number {
  if (l.protocol === "mqtt") return payload + 12 + 4 + new TextEncoder().encode(l.topic ?? "").length + (l.qos === 1 ? 2 : 0);
  return payload + (l.protocol === "tcp" ? 12 : 0);
}

/** Two stations' shadowing: one draw for the pair and the places they are in. */
const shadowOf = (s: IotState, env: Environment, a: string, b: string): number => {
  const at = (id: string) => {
    const p = placeOf(s, id);
    return `${id}@${p.x},${p.y}`;
  };
  return shadowDb(env, s.radio?.seed ?? 1, at(a), at(b));
};

export function budgetOf(s: IotState, a: string, b: string, p: RadioProfile, bytes: number): LinkBudget {
  const env = environmentOf(s);
  return linkBudget(p, env, { distanceM: distanceOf(s, a, b), bytes, shadowDb: shadowOf(s, env, a, b) });
}

/** A telemetry message's usual size in each format, for the numbers shown before anything runs. */
export const TYPICAL_BYTES = { protobuf: 45, json: 170, csv: 20 } as const;

export interface HopBudget {
  readonly from: string;
  readonly to: string;
  readonly budget: LinkBudget;
}
export const linkBudgets = (s: IotState, l: IotLink): HopBudget[] =>
  hopsOf(l).map(([from, to]) => ({ from, to, budget: budgetOf(s, from, to, profileOf(s, l), frameBytes(l, TYPICAL_BYTES[l.format])) }));

export type Quality = "good" | "fair" | "poor" | "none";
/** By the margin over the sensitivity: with little, a person walking past is enough to cut it. */
export const qualityOf = (marginDb: number): Quality => (marginDb >= 15 ? "good" : marginDb >= 5 ? "fair" : marginDb >= -3 ? "poor" : "none");
export const worstQuality = (hops: readonly HopBudget[]): Quality => qualityOf(Math.min(...hops.map((h) => h.budget.marginDb)));

/** Whether a link's receivers are everyone on the channel. */
export const isBroadcast = (l: IotLink): boolean => l.protocol === "espnow" && l.peer === ESPNOW_BROADCAST;

