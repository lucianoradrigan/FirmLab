// Línea T, T4.1: what is left of a radio signal at a distance, and how many packets survive. A
// log-distance path loss with a shadowing term that stays put while nobody moves, the receiver's
// noise and a smooth curve through the one point the data sheet gives: the sensitivity and the packet
// error rate it is defined at. Teaching numbers, not a site survey. Pure.
import { hash, normal, random } from "./random.ts";

export const LIGHT_SPEED = 299_792_458;
/** Closer than this the antennas are in each other's near field and the formula means nothing. */
export const MIN_DISTANCE_M = 0.1;

export interface Cite {
  readonly what: { readonly es: string; readonly en: string };
  /** Document, version, and table or section. */
  readonly where: string;
  /** false: known, but the document could not be opened to check it («por verificar»). */
  readonly verified: boolean;
}
export type RadioProfileId = "wifi-b-1m" | "wifi-n-mcs7" | "espnow-1m" | "ble-1m" | "ble-coded-125k" | "lora";
export interface RadioProfile {
  readonly id: RadioProfileId;
  readonly freqHz: number;
  readonly bandwidthHz: number;
  readonly txDbm: number;
  readonly noiseFigureDb: number;
  readonly sensitivityDbm: number;
  readonly perAtSensitivity: number;
  /** The packet the sensitivity is measured with. */
  readonly refBytes: number;
  /** The width of the step from «arrives» to «does not», in dB: illustrative. */
  readonly slopeDb: number;
  /** A packet that much stronger than another on top of it is still read, in dB. */
  readonly captureDb: number;
  /** Whether a sender listens before it talks (Wi-Fi does; a plain LoRa node does not). */
  readonly listens: boolean;
  /** The time on the air of a packet with this many bytes of the application's data. */
  airtimeUs(bytes: number): number;
  readonly cite: readonly Cite[];
}
export interface Environment {
  readonly id: string;
  /** The path loss exponent: 2 in free space. */
  readonly n: number;
  readonly sigmaDb: number;
  readonly extraLossDb: number;
}
export interface LinkBudget {
  readonly distanceM: number;
  readonly pathLossDb: number;
  readonly rssiDbm: number;
  readonly snrDb: number;
  /** What is left over the sensitivity. */
  readonly marginDb: number;
  readonly per: number;
  readonly airtimeUs: number;
}
export interface BudgetInput {
  readonly distanceM: number;
  readonly bytes: number;
  /** Antenna gains, in dBi. */
  readonly txGainDbi?: number;
  readonly rxGainDbi?: number;
  /** This link's shadowing (shadowDb). */
  readonly shadowDb?: number;
}

/** The loss of the first metre in free space. */
export const pathLoss1m = (freqHz: number): number => 20 * Math.log10((4 * Math.PI * freqHz) / LIGHT_SPEED);

export const pathLoss = (freqHz: number, env: Environment, distanceM: number, shadow = 0): number =>
  pathLoss1m(freqHz) + 10 * env.n * Math.log10(Math.max(MIN_DISTANCE_M, distanceM)) + shadow + env.extraLossDb;

/** Thermal noise in the receiver's band, with its noise figure. */
export const noiseFloor = (bandwidthHz: number, noiseFigureDb = 0): number => -174 + 10 * Math.log10(bandwidthHz) + noiseFigureDb;

/** The chance of losing a packet of the reference size: exactly perAtSensitivity at the sensitivity. */
export function perRef(p: RadioProfile, rssiDbm: number): number {
  const p0 = p.perAtSensitivity;
  return 1 / (1 + (Math.exp((rssiDbm - p.sensitivityDbm) / p.slopeDb) * (1 - p0)) / p0);
}

/** However short, a packet needs its preamble heard: size buys at most this much. Illustrative. */
export const SHORT_PACKET_GAIN_DB = 3;

/**
 * The same for a packet of any size: a longer one has more bits to go wrong. Without the floor the
 * power law would let a 50-byte packet through a third of the times 25 dB under the sensitivity.
 */
export const packetErrorRate = (p: RadioProfile, rssiDbm: number, bytes: number): number =>
  Math.max(1 - (1 - perRef(p, rssiDbm)) ** (Math.max(1, bytes) / p.refBytes), perRef(p, rssiDbm + SHORT_PACKET_GAIN_DB));

export function linkBudget(p: RadioProfile, env: Environment, x: BudgetInput): LinkBudget {
  const pathLossDb = pathLoss(p.freqHz, env, x.distanceM, x.shadowDb ?? 0);
  const rssiDbm = p.txDbm + (x.txGainDbi ?? 0) + (x.rxGainDbi ?? 0) - pathLossDb;
  return {
    distanceM: x.distanceM,
    pathLossDb,
    rssiDbm,
    snrDb: rssiDbm - noiseFloor(p.bandwidthHz, p.noiseFigureDb),
    marginDb: rssiDbm - p.sensitivityDbm,
    per: packetErrorRate(p, rssiDbm, x.bytes),
    airtimeUs: p.airtimeUs(x.bytes),
  };
}

/** Where the signal falls to the sensitivity, without shadowing. */
export const rangeM = (p: RadioProfile, env: Environment, gainsDbi = 0): number =>
  Math.max(MIN_DISTANCE_M, 10 ** ((p.txDbm + gainsDbi - p.sensitivityDbm - pathLoss1m(p.freqHz) - env.extraLossDb) / (10 * env.n)));

/**
 * A link's shadowing: normal with the environment's deviation, the same both ways and until one of
 * the ends moves (its place is part of the seed).
 */
export function shadowDb(env: Environment, seed: number, a: string, b: string): number {
  if (env.sigmaDb === 0) return 0;
  return env.sigmaDb * normal(random(hash([String(seed), ...[a, b].sort()].join("|"))));
}
