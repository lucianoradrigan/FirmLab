// Etapa 23.6: the project labs OBJ-01…06, each around one recognisable object. Their Uno version
// (packs/firmware/arduino-uno-r3/labs/OBJ-0x) runs in avr8js with its parts drawn live; this file
// says which parts each one wires and to which pins (the same pins as the part pages, PART_PINS),
// and the scene the preview adds around them: what the radar sees, where the lamp is, the door.

export interface ObjectLabPart {
  /** Unique within the lab: the device id in the emulator. */
  readonly id: string;
  /** packs/components/<module>. */
  readonly module: string;
  readonly pins: Readonly<Record<string, string>>;
}

/**
 * - radar: the HC-SR04 turns with the servo; it reads a box (its distance is the slider) between
 *   40° and 60°, and a wall at 150 cm elsewhere. The preview draws the points it reports.
 * - light: a lamp at an angle (the slider); each LDR, 20° to its side of the servo, sees more light
 *   the closer it points to the lamp.
 * - alarm: a door contact on D2 (closed pulls it to GND), and a gateway that publishes the notices.
 */
export type ObjectScene = "radar" | "light" | "alarm";

export interface ObjectLab {
  readonly parts: readonly ObjectLabPart[];
  readonly scene?: ObjectScene;
}

const SONAR = { id: "sonar", module: "hc-sr04", pins: { TRIG: "PB4", ECHO: "PB3" } } as const;
const SERVO = { id: "servo", module: "servo", pins: { SIGNAL: "PB1" } } as const;
const BUZZER = { id: "buzzer", module: "buzzer-passive", pins: { IN: "PB0" } } as const;

export const OBJECT_LABS: Readonly<Record<string, ObjectLab>> = {
  "OBJ-01": { parts: [SONAR, SERVO] },
  "OBJ-02": { parts: [SONAR, SERVO], scene: "radar" },
  "OBJ-03": { parts: [{ id: "strip", module: "ws2812b-strip", pins: { DIN: "PD6" } }, { id: "ldr", module: "ldr", pins: { DIVIDER: "PC0" } }] },
  "OBJ-04": {
    parts: [{ id: "keypad", module: "keypad-4x4", pins: { R1: "PD2", R2: "PD3", R3: "PD4", R4: "PD5", C1: "PC0", C2: "PC1", C3: "PC2", C4: "PC3" } }, BUZZER, SERVO],
  },
  "OBJ-05": {
    parts: [{ id: "left", module: "ldr", pins: { DIVIDER: "PC0" } }, { id: "right", module: "ldr", pins: { DIVIDER: "PC1" } }, SERVO],
    scene: "light",
  },
  "OBJ-06": { parts: [BUZZER, { id: "relay", module: "relay", pins: { IN: "PD7" } }], scene: "alarm" },
};

/** The door contact of OBJ-06. */
export const DOOR_PIN = "PD2";

/** What the radar's HC-SR04 reads at an angle: the box, or the wall behind it. */
export const radarCm = (angle: number, boxCm: number): number => (angle >= 40 && angle <= 60 ? boxCm : 150);

/** The light an LDR sees (lux) pointing at `aim` degrees with the lamp at `lamp`: a cosine beam. */
export function beamLux(aim: number, lamp: number): number {
  const off = Math.min(90, Math.abs(aim - lamp));
  return Math.round(10 + 490 * Math.cos((off * Math.PI) / 180) ** 2);
}

/** A radar line of OBJ-02's monitor, «radar: <angle> <cm>». */
export function radarPoint(line: string): { angle: number; cm: number } | null {
  const m = /^radar: (\d+) (-?\d+)/.exec(line.trim());
  return m ? { angle: Number(m[1]), cm: Number(m[2]) } : null;
}

/** A notice of OBJ-06 for the gateway, «aviso: <topic> <message>». */
export function alarmNotice(line: string): { topic: string; message: string } | null {
  const m = /^aviso: (\S+) (.+)$/.exec(line.trim());
  return m ? { topic: m[1] ?? "", message: m[2] ?? "" } : null;
}
