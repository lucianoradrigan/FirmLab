// Etapa 18.9: the emulator's power meter. The engine says how long each part spent in each state,
// in simulated time (sim-core power.ts); this module turns that into charge and an average
// current with the figures the datasheets publish: the chip's modes (packs/mcus/<mcu>/chip.json)
// and the sensors' (packs/components/<id>/module.json). No currents of its own: a state with no
// published figure is counted as time and said so, never guessed.
import type { PowerSnapshot } from "@firmlab/sim-core";
import { type Figure, figureOf } from "@/features/board/power/power-budget";

interface Current {
  readonly typ?: number;
  readonly max?: number;
}

/** A chip's power mode, as its content has it. */
export interface ChipMode {
  readonly id: string;
  readonly name: string;
  readonly currentMa?: Current;
}

/** A sensor's cited mode, as its module pack has it. */
export interface SensorMode {
  readonly mode: string;
  readonly currentMa: Current;
}

/** What the ESP32-S3 does inside vTaskDelay: stays clocked (no power management) or light-sleeps. */
export type DelayMode = "modem-sleep" | "light-sleep";
export const DELAY_MODES: readonly DelayMode[] = ["modem-sleep", "light-sleep"];

/**
 * Each engine's CPU states and the chip mode each one is. avr8js: SLEEP in the mode SMCR chose (the
 * ADC noise reduction and standby modes have no published figure). wasm (the ESP32-S3 sensor labs):
 * "busy" is the CPU running with the radio off, modem-sleep in Espressif's table; "delay" depends
 * on whether automatic light sleep is on, which the student picks.
 */
export const CPU_STATES: Readonly<Record<string, Readonly<Record<string, string | "delay" | null>>>> = {
  avr8js: { active: "active", idle: "idle", "power-save": "power-save", "power-down": "power-down", "adc-noise": null, standby: null, "ext-standby": null, reserved: null },
  wasm: { busy: "modem-sleep", delay: "delay" },
};

/**
 * Each sensor model's states and the module's mode each one is (its `mode` text, exactly).
 * `perEntry`: the mode is an average at one measurement a second, so each measurement costs that
 * current for one second (the BME688's forced T, P and H: no current during the measurement is
 * published). `upper`: the closest published mode draws more (the MPU-6050 awake: its figure
 * includes the DMP). A state mapped to null has no figure.
 */
/** A perEntry mode's figure is an average over this long per measurement. */
const PER_ENTRY_SECONDS = 1;

export interface SensorState {
  readonly mode: string;
  readonly perEntry?: true;
  readonly upper?: true;
}
export const SENSOR_STATES: Readonly<Record<string, Readonly<Record<string, SensorState | null>>>> = {
  bme688: {
    sleep: { mode: "sleep" },
    measuring: { mode: "humidity, pressure and temperature once a second (forced mode)", perEntry: true },
    heating: { mode: "heater at 320 °C, constant" },
  },
  bmi270: {
    suspend: { mode: "suspend" },
    "acc-low-power": { mode: "accelerometer only, low power" },
    acc: { mode: "accelerometer only, normal" },
    "acc-gyr": { mode: "accelerometer and gyroscope, normal" },
    "acc-gyr-performance": { mode: "accelerometer and gyroscope, performance" },
    gyr: null,
  },
  bmm350: {
    suspend: { mode: "suspend (settings kept)" },
    normal: { mode: "normal, 100 Hz, regular power" },
  },
  mpu6050: {
    sleep: { mode: "idle" },
    "acc-cycle": { mode: "accelerometer only, low power at 1.25 Hz" },
    acc: { mode: "accelerometer only" },
    "acc-gyr": { mode: "gyroscope, accelerometer and DMP", upper: true },
  },
};

/** How a row is named on screen: a chip mode's name, a sensor mode by its index, or the raw state. */
export type RowName =
  | { readonly kind: "chip"; readonly name: string }
  | { readonly kind: "module"; readonly index: number }
  | { readonly kind: "state"; readonly state: string };

export interface MeterRow {
  readonly state: string;
  readonly name: RowName;
  readonly ms: number;
  readonly entries: number;
  /** Of the part's time, 0 to 1. */
  readonly share: number;
  /** The current used, or null when nothing is published for this state. */
  readonly figure: Figure | null;
  readonly perEntry: boolean;
  readonly upper: boolean;
  /** Charge in mA·s. */
  readonly mAs: number;
}

export interface MeterPart {
  readonly key: string;
  readonly model: string;
  readonly cpu: boolean;
  readonly rows: readonly MeterRow[];
  readonly mAs: number;
  /** Its average over the run, in mA. */
  readonly averageMa: number;
  /** Time in states with no figure, ms. */
  readonly unknownMs: number;
}

export interface Meter {
  readonly ms: number;
  readonly parts: readonly MeterPart[];
  readonly averageMa: number;
  /** Some time had no figure: the average is a lower bound. */
  readonly partial: boolean;
  /** Some figure is only a maximum, or a mode that draws more: the average leans high there. */
  readonly leansHigh: boolean;
}

export interface MeterInput {
  readonly snapshot: PowerSnapshot;
  readonly chipModes: readonly ChipMode[];
  /** A sensor model's cited modes (its module pack's `power`). */
  readonly sensorModes: (model: string) => readonly SensorMode[] | undefined;
  readonly delay: DelayMode;
}

function cpuRow(engine: string, state: string, chip: readonly ChipMode[], delay: DelayMode): { name: RowName; figure: Figure | null } {
  const mapped = CPU_STATES[engine]?.[state];
  const id = mapped === "delay" ? delay : mapped;
  const mode = id ? chip.find((m) => m.id === id) : undefined;
  if (!mode) return { name: { kind: "state", state }, figure: null };
  return { name: { kind: "chip", name: mode.name }, figure: mode.currentMa ? (figureOf(mode.currentMa) ?? null) : null };
}

export function meter({ snapshot, chipModes, sensorModes, delay }: MeterInput): Meter {
  const parts: MeterPart[] = [];
  for (const part of snapshot.parts) {
    const cpu = part.key === "cpu";
    const total = Object.values(part.states).reduce((sum, s) => sum + s.ms, 0);
    const rows: MeterRow[] = [];
    for (const [state, t] of Object.entries(part.states)) {
      let name: RowName = { kind: "state", state };
      let figure: Figure | null = null;
      let perEntry = false;
      let upper = false;
      if (cpu) {
        ({ name, figure } = cpuRow(part.model, state, chipModes, delay));
      } else {
        const map = SENSOR_STATES[part.model]?.[state];
        const modes = sensorModes(part.model) ?? [];
        const index = map ? modes.findIndex((m) => m.mode === map.mode) : -1;
        const mode = modes[index];
        if (map && mode) {
          name = { kind: "module", index };
          figure = figureOf(mode.currentMa) ?? null;
          perEntry = map.perEntry === true;
          upper = map.upper === true;
        }
      }
      const mAs = figure ? (perEntry ? figure.ma * PER_ENTRY_SECONDS * t.entries : (figure.ma * t.ms) / 1000) : 0;
      rows.push({ state, name, ms: t.ms, entries: t.entries, share: total > 0 ? t.ms / total : 0, figure, perEntry, upper, mAs });
    }
    rows.sort((a, b) => b.ms - a.ms);
    const mAs = rows.reduce((sum, r) => sum + r.mAs, 0);
    const unknownMs = rows.reduce((sum, r) => sum + (r.figure ? 0 : r.ms), 0);
    parts.push({ key: part.key, model: part.model, cpu, rows, mAs, averageMa: snapshot.at > 0 ? mAs / (snapshot.at / 1000) : 0, unknownMs });
  }
  // The CPU first, then the sensors by address.
  parts.sort((a, b) => (a.cpu === b.cpu ? a.key.localeCompare(b.key) : a.cpu ? -1 : 1));
  const mAs = parts.reduce((sum, p) => sum + p.mAs, 0);
  return {
    ms: snapshot.at,
    parts,
    averageMa: snapshot.at > 0 ? mAs / (snapshot.at / 1000) : 0,
    partial: parts.some((p) => p.unknownMs > 0),
    leansHigh: parts.some((p) => p.rows.some((r) => r.ms > 0 && (r.upper || r.figure?.isMax === true))),
  };
}
