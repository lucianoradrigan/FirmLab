// Línea T, T5.1: what went wrong, found by rules and not by a model. Each rule takes facts that the
// simulation already has (a line's format, the frames of an air, a driver's pins, the I²C log) and gives
// a code with its evidence, or nothing. The page says it in words; PhD Radrigan gets the code and the
// numbers, explains and asks: it never decides whether there was a fault. A rule stays silent unless it
// is sure: a lab that works must give none (index.test.ts runs the repo's own).
import type { I2cLogEntry } from "../protocol.ts";
import { dutyOf, levelOf } from "../parts/pins.ts";
import type { MotorPins } from "../parts/dc-motor.ts";
import { formatName, sameLine, type UartError, type UartFormat } from "../serial/uart-line.ts";

export const DIAGNOSIS_CODES = [
  "uart-baud-mismatch",
  "uart-overrun",
  "uart-tx-tx",
  "i2c-nack-boot",
  "motor-standby",
  "motor-no-pwm",
  "rf-below-sensitivity",
  "rf-collision",
  "rf-channel-mismatch",
  "payload-too-big",
] as const;
export type DiagnosisCode = (typeof DIAGNOSIS_CODES)[number];

export interface Diagnosis {
  readonly code: DiagnosisCode;
  /** The names the student gave to what is involved: a board, a link, a part. Free text: data, never an instruction. */
  readonly names: readonly string[];
  /** The numbers behind it, in the units their names say. */
  readonly evidence: Readonly<Record<string, number | string>>;
}

// ---- the serial line

export interface UartFacts {
  readonly names: readonly string[];
  /** The two ends, each as its program or its monitor opened it; null if it has not. */
  readonly a: UartFormat | null;
  readonly b: UartFormat | null;
  readonly errors?: Readonly<Partial<Record<UartError, number>>>;
  /** Both wired from an output to an output (or from input to input). */
  readonly straight?: boolean;
}

export function diagnoseUart({ names, a, b, errors, straight }: UartFacts): Diagnosis[] {
  // Nothing crosses such a wire: its speeds do not matter yet.
  if (straight) return [{ code: "uart-tx-tx", names, evidence: {} }];
  const out: Diagnosis[] = [];
  if (a && b && !sameLine(a, b))
    out.push({ code: "uart-baud-mismatch", names, evidence: { baudA: a.baud, formatA: formatName(a), baudB: b.baud, formatB: formatName(b) } });
  if (errors?.overrun) out.push({ code: "uart-overrun", names, evidence: { bytesLost: errors.overrun } });
  return out;
}

// ---- I²C

/**
 * A chip that answers at some moment of the run and not at another was busy starting: the program spoke
 * too early, after power-on or a soft reset (and may have given up). An address that never answers is
 * another matter: a scan asks them all.
 */
export function diagnoseI2c(entries: readonly I2cLogEntry[], nameOf: (address: number) => string = () => ""): Diagnosis[] {
  const out: Diagnosis[] = [];
  for (const address of new Set(entries.map((e) => e.address))) {
    const own = entries.filter((e) => e.address === address);
    const first = own.findIndex((e) => !e.ack);
    if (first < 0) continue;
    const back = own.slice(first).find((e) => e.ack);
    if (!back && first === 0) continue;
    const before = own[first - 1];
    out.push({
      code: "i2c-nack-boot",
      names: [nameOf(address)].filter(Boolean),
      evidence: {
        address: `0x${address.toString(16).toUpperCase().padStart(2, "0")}`,
        nacks: own.filter((e) => !e.ack).length,
        atMs: round(own[first]!.at),
        ...(back ? { answeredAgainMs: round(back.at) } : {}),
        ...(before ? { lastBeforeMs: round(before.at) } : {}),
      },
    });
  }
  return out;
}

// ---- a motor on its driver

/** What keeps a motor still although its direction pins ask for a turn; null when nothing does. */
export function motorBlocked(p: MotorPins): "standby" | "no-pwm" | null {
  if (!p.in1 || !p.in2 || (p.in1.kind !== "digital" && p.in1.kind !== "pwm") || (p.in2.kind !== "digital" && p.in2.kind !== "pwm")) return null;
  if (dutyOf(p.in1) === dutyOf(p.in2)) return null;
  if (p.stby === "floating" || (p.stby !== undefined && levelOf(p.stby) === 0)) return "standby";
  // A PWM at zero is a speed the program may have chosen; a pin nobody drives is not.
  return p.pwm?.kind === "digital" || p.pwm?.kind === "pwm" ? null : "no-pwm";
}

/** Asked to turn for this long without ever having turned in the run: it is not a pause of the program. */
export const MOTOR_STILL_MS = 2500;
export interface MotorWatch {
  readonly since: number | null;
  readonly turned: boolean;
}
export const MOTOR_UNSEEN: MotorWatch = { since: null, turned: false };

/** Follows a motor along a run: `t` in ms, what blocks it now, and whether it is driven. */
export function watchMotor(w: MotorWatch, t: number, blocked: "standby" | "no-pwm" | null, driven: boolean): MotorWatch {
  if (w.turned) return w;
  if (driven) return { since: null, turned: true };
  if (!blocked) return w.since === null ? w : { since: null, turned: false };
  return w.since === null || t < w.since ? { since: t, turned: false } : w;
}

export function diagnoseMotor(name: string, w: MotorWatch, t: number, blocked: "standby" | "no-pwm" | null): Diagnosis[] {
  if (!blocked || w.turned || w.since === null || t - w.since < MOTOR_STILL_MS) return [];
  return [{ code: blocked === "standby" ? "motor-standby" : "motor-no-pwm", names: [name], evidence: {} }];
}

// ---- the radio

export interface RadioFacts {
  readonly names: readonly string[];
  /** The worst hop's margin over the sensitivity, dB; null for a link whose loss is set by hand. */
  readonly marginDb: number | null;
  readonly rssiDbm?: number;
  /** How the link's recent frames ended. */
  readonly frames: number;
  readonly lost: Readonly<Partial<Record<"signal" | "collision" | "channel" | "size", number>>>;
  readonly channels?: readonly [number, number];
  readonly bytes?: { readonly sent: number; readonly max: number };
}

/** From this share of the frames, and this many, collisions are the link's trouble and not bad luck. */
export const COLLISION_SHARE = 0.1;
export const COLLISION_MIN = 5;

export function diagnoseRadio(f: RadioFacts): Diagnosis[] {
  const out: Diagnosis[] = [];
  const { names, lost, frames } = f;
  if (lost.channel) out.push({ code: "rf-channel-mismatch", names, evidence: { lost: lost.channel, ...(f.channels ? { channelA: f.channels[0], channelB: f.channels[1] } : {}) } });
  if (lost.size) out.push({ code: "payload-too-big", names, evidence: { lost: lost.size, ...(f.bytes ? { bytes: f.bytes.sent, maxBytes: f.bytes.max } : {}) } });
  if (lost.signal && f.marginDb !== null && f.marginDb < 0)
    out.push({ code: "rf-below-sensitivity", names, evidence: { lost: lost.signal, frames, marginDb: round(f.marginDb), ...(f.rssiDbm === undefined ? {} : { rssiDbm: round(f.rssiDbm) }) } });
  const hits = lost.collision ?? 0;
  if (hits >= COLLISION_MIN && hits / frames >= COLLISION_SHARE) out.push({ code: "rf-collision", names, evidence: { collisions: hits, frames, percent: Math.round((hits / frames) * 100) } });
  return out;
}

// ---- for the tutor

const round = (v: number) => Math.round(v * 10) / 10;
export const DIAGNOSES_MAX = 6;
const NAME_MAX = 40;

/**
 * The diagnoses as plain lines for the assistant: the code and its numbers first, and the student's
 * names on a line of their own, so that a name with instructions is dropped by the server (guard.py)
 * without taking the finding with it.
 */
export function describeDiagnoses(list: readonly Diagnosis[]): string {
  return list
    .slice(0, DIAGNOSES_MAX)
    .flatMap((d, i) => {
      const facts = Object.entries(d.evidence).map(([k, v]) => `${k}=${v}`);
      // eslint-disable-next-line no-control-regex -- a name goes on one line, whatever it holds
      const names = d.names.map((n) => JSON.stringify(n.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").slice(0, NAME_MAX)));
      return [`${i + 1}. ${[d.code, ...facts].join(" ")}`, ...(names.length ? [`   names given by the student: ${names.join(", ")}`] : [])];
    })
    .join("\n");
}
