import { seededRandom } from "./stats.ts";

// Etapa 18.3: time in the register models. A real chip takes time: it does not answer its address
// for ~2 ms after a reset, a measurement lands after its duration, a data-ready flag comes back
// once per period and goes away when the data is read. The models learn the time from a virtual
// clock that the engine driving them owns (the WebAssembly driver's delays, avr8js's CPU cycles,
// Pyodide's time.sleep), never from Date.now(), and the durations from the bench's measurements
// (packs/components/<sensor>/timing/<chip>.json).
//
// Two modes (decision D6): "real", the measured times; "ideal", the behaviour before Etapa 18 (all
// at once, data always ready, never a NACK), kept so a student can compare.

export type TimingMode = "real" | "ideal";
export const TIMING_MODES: readonly TimingMode[] = ["real", "ideal"];

/** Microseconds of simulated time. */
export interface Clock {
  now(): number;
  /** Moves the clock on (an I²C transaction, a delay); a clock driven from outside ignores it. */
  advance(us: number): void;
}

/** A clock that only moves when told: the WebAssembly engine's, Pyodide's, a test's. */
export class SimClock implements Clock {
  private us = 0;

  now(): number {
    return this.us;
  }

  advance(us: number): void {
    if (us > 0) this.us += us;
  }
}

/** A clock read from somewhere else (avr8js: the CPU's cycles at 16 MHz). Advancing it does nothing. */
export class ExternalClock implements Clock {
  private readonly source: () => number;

  constructor(source: () => number) {
    this.source = source;
  }

  now(): number {
    return this.source();
  }

  advance(): void {}
}

/** One measured step: median, p10 and p90 in µs, and how the chip behaves while it lasts. */
export interface TimingStepSpec {
  readonly medianUs: number;
  readonly p10Us: number;
  readonly p90Us: number;
  /** The chip does not acknowledge its address during the step. */
  readonly nack: boolean;
  /** The data-ready flag is cleared when the data is read (a period). */
  readonly clearsOnRead: boolean;
}

export type DeviceTiming = Readonly<Record<string, TimingStepSpec>>;

/** A timing file (pack-schema SensorTimingSchema, contract v2), structurally. */
export interface TimingFileLike {
  readonly sensor: string;
  readonly pasos: readonly {
    readonly id: string;
    readonly mediana_ms: number;
    readonly p10_ms: number;
    readonly p90_ms: number;
    readonly nack: boolean;
    readonly borra_al_leer: boolean;
  }[];
}

export function deviceTimingFromFile(file: TimingFileLike): DeviceTiming {
  const out: Record<string, TimingStepSpec> = {};
  for (const p of file.pasos)
    out[p.id] = { medianUs: p.mediana_ms * 1000, p10Us: p.p10_ms * 1000, p90Us: p.p90_ms * 1000, nack: p.nack, clearsOnRead: p.borra_al_leer };
  return out;
}

const step = (medianMs: number, p10Ms: number, p90Ms: number, nack = false, clearsOnRead = false): TimingStepSpec => ({
  medianUs: medianMs * 1000,
  p10Us: p10Ms * 1000,
  p90Us: p90Ms * 1000,
  nack,
  clearsOnRead,
});

/**
 * The defaults: what the bench measured on the IM-V2's chip-a (2026-12-14, I²C at 400 kHz), the
 * same numbers as packs/components/<sensor>/timing/chip-a.json (a test keeps them equal). CC-BY-4.0:
 * "Medido por Luciano Radrigan en una IM-V2 de InertialMetrics".
 */
export const MEASURED_TIMING: Readonly<Record<"bme688" | "bmi270" | "bmm350", DeviceTiming>> = {
  bme688: {
    reset_a_respuesta: step(0.223, 0.22, 0.234),
    medicion_forzada_con_calentador: step(118.86, 118.86, 118.877),
    medicion_forzada_sin_calentador: step(16.068, 16.067, 16.068),
  },
  bmi270: {
    reset_a_respuesta: step(1.816, 1.799, 1.828, true),
    init_ok: step(9.779, 9.777, 9.787),
    subida_config: step(228.845, 228.833, 228.85),
    primer_dato_acc: step(44.113, 44.108, 44.128),
    primer_dato_gyr: step(54.258, 54.254, 54.282),
    primer_giro_distinto_de_0: step(54.571, 54.566, 54.596),
    periodo_drdy: step(9.986, 9.974, 9.988, false, true),
  },
  bmm350: {
    reset_a_respuesta: step(2.051, 2.051, 2.059, true),
    otp_palabra: step(0.269, 0.269, 0.279),
    bit_reset: step(12.495, 12.492, 12.499),
    flux_guide_reset: step(16.741, 16.729, 16.75),
    normal_a_drdy: step(18.067, 18.06, 18.071),
    periodo_drdy: step(9.955, 9.955, 9.955, false, true),
  },
};

/** What a register model needs to know about time: the mode, the clock and how long a step lasts. */
export interface TimingContext {
  /** Changes at run time: the interface's "Tiempos: reales / ideales" switch. */
  mode: TimingMode;
  readonly clock: Clock;
  /** µs a step lasts for this sensor: its median, or a sample between p10 and p90 with a seed. Undefined: not measured. */
  duration(sensor: string, stepId: string): number | undefined;
  /** The measured step itself (its NACK and clear-on-read flags). */
  spec(sensor: string, stepId: string): TimingStepSpec | undefined;
}

export interface TimingOptions {
  readonly mode?: TimingMode;
  readonly clock?: Clock;
  /** Per sensor: the measured steps. Default: MEASURED_TIMING. */
  readonly table?: Readonly<Record<string, DeviceTiming>>;
  /** With a seed, each step lasts a time drawn between its p10 and p90; without, its median. */
  readonly seed?: number;
}

export function timingContext(options: TimingOptions = {}): TimingContext {
  const table: Readonly<Record<string, DeviceTiming>> = options.table ?? MEASURED_TIMING;
  const random = options.seed === undefined ? null : seededRandom(options.seed);
  return {
    mode: options.mode ?? "ideal",
    clock: options.clock ?? new SimClock(),
    spec: (sensor, id) => table[sensor]?.[id],
    duration: (sensor, id) => {
      const s = table[sensor]?.[id];
      if (!s) return undefined;
      return random ? s.p10Us + (s.p90Us - s.p10Us) * random() : s.medianUs;
    },
  };
}

/**
 * µs an I²C transaction takes on the wire: a start (or repeated start) and the address byte with
 * its acknowledge (1 + 9 bits), 9 bits per data byte (8 and the acknowledge), and a stop (1 bit).
 * No clock stretching and no gaps between bytes: a real controller adds some, so this is a floor.
 */
export function i2cBitsUs(bits: number, hz: number): number {
  return (bits * 1_000_000) / hz;
}

export const I2C_START_ADDRESS_BITS = 10;
export const I2C_BYTE_BITS = 9;
export const I2C_STOP_BITS = 1;
