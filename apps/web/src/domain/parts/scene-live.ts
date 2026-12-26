// Línea T, T2.3: what a 3D or 2D scene shows of the parts, in one vocabulary, and the one place where
// a part's behaviour (domain/parts/live.ts) becomes it. The bench and the project's assembly draw the
// same thing with their own shapes: an LED's light, a servo's angle, a motor's shaft, a relay's
// lever, a strip's colours.
import type { PinState, Playback } from "@firmlab/sim-core";
import { channelLight, CONTINUOUS_SERVO, continuousServoFromPin, type DeviceState, dutyOf, halfStepsPerTurn, type MotorMode, type MotorShaft, MotorTrack, motorFromPins, type Rgb, STILL_SHAFT, stepperRpm } from "@firmlab/sim-core/parts";
import type { ModulePack } from "@firmlab/pack-schema/module";
import type { Part } from "../integration";
import { liveOf, powered, type WiredPart, wiringOf } from "./live";

/** A shaft that turns: a motor's, positive CW seen from its tip. */
export interface ShaftLive {
  readonly angleRad: number;
  readonly rpm: number;
  readonly mode: MotorMode;
}

export interface SceneLive {
  /** LED item → brightness 0…1 and its colour. */
  readonly leds: ReadonlyMap<string, { readonly level: number; readonly color: string }>;
  readonly servos: ReadonlyMap<string, number>;
  readonly buzzing: ReadonlySet<string>;
  readonly motors: ReadonlyMap<string, ShaftLive>;
  /** Relay item → its contact is closed (the coil pulls the lever). */
  readonly relays: ReadonlyMap<string, boolean>;
  /** Strip item → the colour of each of its LEDs, from DIN on. */
  readonly strips: ReadonlyMap<string, readonly Rgb[]>;
  /** T2b.8: item → the small lights of its model by name (a stepper's driver: A, B, C, D), 0…1. */
  readonly marks: ReadonlyMap<string, Readonly<Record<string, number>>>;
  /** T2b.3: battery holders switched off. */
  readonly off: ReadonlySet<string>;
  readonly lcd: ReadonlyMap<string, readonly string[]>;
  /** Línea P, P2: OLED item → its lit dots, one bit each, row by row (hex); dark: no entry. */
  readonly oled: ReadonlyMap<string, string>;
  readonly pressed: ReadonlySet<string>;
  /** Knob item → 0…1. */
  readonly knobs: ReadonlyMap<string, number>;
  /** HC-SR04 item → distance (cm). */
  readonly cm: ReadonlyMap<string, number>;
  /** LDR item → light (lux). */
  readonly lux: ReadonlyMap<string, number>;
}

export const NO_LIVE: SceneLive = {
  leds: new Map(),
  servos: new Map(),
  buzzing: new Set(),
  motors: new Map(),
  relays: new Map(),
  strips: new Map(),
  marks: new Map(),
  off: new Set(),
  lcd: new Map(),
  oled: new Map(),
  pressed: new Set(),
  knobs: new Map(),
  cm: new Map(),
  lux: new Map(),
};

/** What comes from the program (the rest of a scene is what the student moves). */
export type PartsScene = Pick<SceneLive, "leds" | "servos" | "buzzing" | "motors" | "relays" | "strips" | "marks" | "lcd" | "oled">;

const LED_HEX: Readonly<Record<string, string>> = { red: "#ff2a1f", yellow: "#ffd21f", green: "#2bff5a", blue: "#3a7bff", white: "#ffffff" };

/** A part of a scene: how it is wired, and an LED's colour. */
export interface ScenePart extends WiredPart {
  readonly color?: string | undefined;
}

/** How a scene reads a run at the instant it draws. */
export interface SceneSource {
  readonly pins: ReadonlyMap<string, PinState>;
  /** A pin's light, 0…1, since the last look. */
  light(pin: string): number;
  angle(pin: string): number | null;
  device(part: string): DeviceState | null;
  shaft(part: string): MotorShaft | null;
}

const hex2 = (v: number) =>
  Math.round(Math.max(0, Math.min(1, v)) * 255)
    .toString(16)
    .padStart(2, "0");

/** An RGB LED: the colour its three channels mix, and how bright its brightest one is. */
export function rgbLight(r: number, g: number, b: number): { level: number; color: string } {
  const level = Math.max(r, g, b);
  return level <= 0 ? { level: 0, color: "#ffffff" } : { level, color: `#${hex2(r / level)}${hex2(g / level)}${hex2(b / level)}` };
}

const COILS = ["A", "B", "C", "D"] as const;

export function sceneOf(parts: readonly ScenePart[], src: SceneSource): PartsScene {
  const leds = new Map<string, { level: number; color: string }>();
  const servos = new Map<string, number>();
  const buzzing = new Set<string>();
  const motors = new Map<string, ShaftLive>();
  const relays = new Map<string, boolean>();
  const strips = new Map<string, readonly Rgb[]>();
  const marks = new Map<string, Record<string, number>>();
  const lcd = new Map<string, readonly string[]>();
  const oled = new Map<string, string>();
  for (const p of parts) {
    const light = (signal: string) => (p.pins[signal] ? src.light(p.pins[signal]) : 0);
    if (p.module.id === "led-rgb") {
      const channel = (signal: string) => channelLight(p.pins[signal] && src.pins.has(p.pins[signal]) ? light(signal) : null, p.common ?? "cathode");
      leds.set(p.id, rgbLight(channel("R"), channel("G"), channel("B")));
      continue;
    }
    if (p.module.id === "led") {
      leds.set(p.id, { level: light("ANODE"), color: LED_HEX[p.color ?? "red"] ?? "#ff3030" });
      continue;
    }
    const live = liveOf(p, src.pins, src.device(p.id), src.angle(p.pins["SIGNAL"] ?? ""));
    if (live.kind === "servo" && live.state.angle !== null) servos.set(p.id, live.state.angle);
    else if (live.kind === "buzzer" && live.state.sounding) buzzing.add(p.id);
    else if (live.kind === "device") {
      const s = live.state;
      if (s && "line1" in s) lcd.set(p.id, [String(s["line1"]), String(s["line2"])]);
      if (s?.["on"] === true && typeof s["px"] === "string") oled.set(p.id, s["px"]);
    } else if (live.kind === "relay") {
      relays.set(p.id, live.closed === true);
      leds.set(p.id, { level: live.closed ? 1 : 0, color: "#ff3020" });
    } else if (live.kind === "strip") strips.set(p.id, live.leds);
    else if (live.kind === "motor" || live.kind === "continuous" || live.kind === "stepper") {
      if (live.kind === "stepper") marks.set(p.id, Object.fromEntries(COILS.map((name, i) => [name, (live.coils >> i) & 1])));
      const { angleRad, rpm, mode } = src.shaft(p.id) ?? STILL_SHAFT;
      motors.set(p.id, { angleRad, rpm, mode });
    }
  }
  return { leds, servos, buzzing, motors, relays, strips, marks, lcd, oled };
}

/** What tells one drawn frame from the next: the same key, nothing to draw again. */
export const sceneKey = (s: PartsScene): string =>
  JSON.stringify([
    [...s.leds].map(([id, l]) => [id, Math.round(l.level * 200), l.color]),
    [...s.servos],
    [...s.buzzing],
    [...s.motors].map(([id, m]) => [id, Math.round(m.angleRad * 100), m.mode]),
    [...s.relays],
    [...s.strips],
    [...s.marks],
    [...s.lcd],
    [...s.oled],
  ]);

/** A project's parts on a board. Every engine names the pins as the board's headers do. */
export function sceneParts(parts: readonly Part[], board: string, moduleOf: (id: string) => ModulePack | undefined): ScenePart[] {
  return parts.flatMap((p) => {
    const module = p.board === board ? moduleOf(p.module) : undefined;
    return module ? [{ id: p.id, module, pins: p.pins, color: p.options?.color, ...wiringOf(p, parts, moduleOf) }] : [];
  });
}

/** A driver without the motor's supply: it lets go, whatever its pins say. */
const UNPOWERED = { mode: "stop", basis: "table", speed: 0, rpm: 0, currentMa: 0 } as const;

/** T2b.4: a stepper's shaft is where its rotor is: it does not coast. */
function stepperShaft(part: WiredPart, device: DeviceState | undefined): MotorShaft {
  const half = Number(device?.["half"] ?? 0);
  const rate = Number(device?.["rate"] ?? 0);
  const gear = part.gear ?? "real";
  // Coil A before B turns its shaft as this scene counts positive (CW seen from its tip).
  return { ...STILL_SHAFT, angleRad: (half / halfStepsPerTurn(gear)) * 2 * Math.PI, rpm: stepperRpm(rate, gear), mode: rate > 0 ? "cw" : rate < 0 ? "ccw" : "stop" };
}

/**
 * The shafts of a run's motors. One per run and page, so that the 3D and the panel show the same
 * turn; the student's load on each is kept here too.
 */
export class Shafts {
  private readonly tracks = new Map<string, MotorTrack>();
  private loads: ReadonlyMap<string, number> = new Map();
  private off: ReadonlySet<string> = new Set();
  private readonly listeners = new Set<() => void>();
  private readonly playback: Playback;

  constructor(playback: Playback) {
    this.playback = playback;
  }

  /** Every load, for a view: another map when one changed. */
  readonly allLoads = (): ReadonlyMap<string, number> => this.loads;
  readonly onLoads = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  setLoad(part: string, load: number): void {
    this.loads = new Map(this.loads).set(part, load);
    for (const l of this.listeners) l();
  }

  /** T2b.3: the battery holders switched off; the same for every view of the run. */
  readonly allOff = (): ReadonlySet<string> => this.off;
  setPower(holder: string, on: boolean): void {
    const next = new Set(this.off);
    if (on) next.delete(holder);
    else next.add(holder);
    this.off = next;
    for (const l of this.listeners) l();
  }

  /** The shaft of a motor at an instant of the run; null for a part that has none. */
  at(part: WiredPart, t: number): MotorShaft | null {
    const kind = part.module.simulation.part;
    if (kind === "stepper") return stepperShaft(part, this.playback.deviceAt(part.id, t));
    if (kind !== "dc-motor" && kind !== "servo-continuous") return null;
    const key = `${part.id}|${Object.values(part.pins).join("|")}`;
    let track = this.tracks.get(key);
    if (!track) {
      const state = (signal: string, at: number) => (part.pins[signal] ? this.playback.pins.stateAt(part.pins[signal], at) : undefined);
      track = kind === "servo-continuous" ? new MotorTrack((at) => continuousServoFromPin(state("SIGNAL", at)).motor, CONTINUOUS_SERVO) : new MotorTrack((at) =>
        !powered(part, this.off) ? UNPOWERED : motorFromPins({ in1: state("AIN1", at), in2: state("AIN2", at), pwm: state("PWMA", at), ...(part.pins["STBY"] ? { stby: state("STBY", at) ?? ("floating" as const) } : {}) }),
      );
      this.tracks.set(key, track);
    }
    track.load = this.loads.get(part.id) ?? 0;
    return track.at(t);
  }
}

/** The scene of a stretch of a run, for a view that draws frame by frame. */
export function sceneFrom(playback: Playback, shafts: Shafts, parts: readonly ScenePart[], frame: { from: number; to: number }, angles: Map<string, number>): PartsScene {
  const pins = playback.pins.statesAt(frame.to);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const scene = sceneOf(parts, {
    pins,
    light: (pin) => playback.pins.meanDuty(pin, frame.from, frame.to),
    angle: (pin) => angles.get(pin) ?? null,
    device: (id) => playback.deviceAt(id, frame.to) ?? null,
    shaft: (id) => {
      const p = byId.get(id);
      return p ? shafts.at(p, frame.to) : null;
    },
  });
  // A servo holds its last angle without a signal.
  for (const p of parts) {
    const angle = scene.servos.get(p.id);
    if (angle !== undefined && p.pins["SIGNAL"]) angles.set(p.pins["SIGNAL"], angle);
  }
  return scene;
}

/** One column of a signal's recent wave: how high it was, and whether it changed inside it. */
export interface WaveColumn {
  readonly mean: number;
  readonly busy: boolean;
}

/** T2.6: a pin over a stretch of a run, in `n` columns; null when it never said anything there. */
export function waveOf(playback: Playback, pin: string, from: number, to: number, n: number): WaveColumn[] | null {
  if (!playback.pins.stateAt(pin, to)) return null;
  const step = (to - from) / n;
  return Array.from({ length: n }, (_, i) => {
    const a = from + i * step;
    const mean = playback.pins.meanDuty(pin, a, a + step);
    const state = playback.pins.stateAt(pin, a + step);
    return { mean, busy: state?.kind === "digital" ? mean > 0.001 && mean < 0.999 : false };
  });
}

/** What a pin says now, for the text beside its wave. */
export const pinText = (s: PinState | undefined): string => {
  if (!s) return "—";
  if (s.kind === "digital") return String(s.level);
  if (s.kind === "pwm") return `PWM ${Math.round(dutyOf(s) * 100)} % · ${Math.round(s.hz)} Hz`;
  if (s.kind === "analog") return `${s.volts.toFixed(2)} V`;
  return `RGB ${s.r}, ${s.g}, ${s.b}`;
};
