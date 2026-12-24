import * as z from "zod/mini";
import { NivelSchema } from "./nivel.ts";

// Etapa 13.6: a part as a project uses it (packs/components/<id>/module.json), next to the
// component.json of the KiCad part search when there is one (same id, same datasheet header).
// What a project needs to place it on a board and check the wiring: its bus and signals, its I²C
// addresses, its supply and logic levels, the datasheet sections those facts come from, and the
// engines that can simulate it (Etapa 13.7).

/** How the part talks to the board. */
export const MODULE_BUSES = ["gpio", "adc", "pwm", "i2c", "spi", "onewire", "uart"] as const;

/** What one of its signals needs from the board pin it goes to. */
export const SIGNAL_NEEDS = [
  "gpio-in",
  "gpio-out",
  "adc",
  "pwm",
  "i2c-sda",
  "i2c-scl",
  "spi-mosi",
  "spi-miso",
  "spi-sck",
  "spi-cs",
  "uart-tx",
  "uart-rx",
] as const;

/** Simulation engines: the in-browser behavioural models, the emulators, and the Python mock for Linux boards. */
export const SIM_ENGINES = ["avr8js", "qemu-esp32s3", "renode-stm32g474", "python-mock"] as const;

/**
 * How the part's behaviour is described once for every engine (Etapa 13.7). Etapa 27.4:
 * "spi-device", a chip on an emulator's SPI bus that the device server runs (sim-core src/spi).
 */
export const SENSOR_MODELS = ["analog", "digital-in", "digital-out", "pulse", "i2c-registers", "spi-device", "none"] as const;

/**
 * Etapa 23.2: the behaviour model of sim-core (src/parts) that turns the part's pins into what the
 * interface shows (an angle, a turning wheel, a tone, the colours of a strip) or the other way round.
 */
export const PART_MODELS = ["servo", "dc-motor", "relay", "buzzer-active", "buzzer-passive", "ws2812", "hc-sr04", "ldr", "keypad", "stepper", "led-rgb", "servo-continuous"] as const;

const Text = z.string().check(z.minLength(1));
const Volts = z.number().check(z.positive());
/** Etapa 23.1: a sentence the interface shows in the reader's language. */
const Bilingual = z.strictObject({ en: Text, es: Text });

/**
 * Etapa 21.1 (decision D2.1): how far a rest model's mean error may go for some magnitudes, from the
 * sensor's datasheet. Only for scenarios at rest (quieto, reposo), where the verdict's bound is
 * max(0.1·sd_real, valor) (sensor-fidelity.ts). A magnitude without one keeps the plain D2 rule.
 */
export const RestToleranceSchema = z.strictObject({
  /** The model magnitudes it applies to (acc_x, mag_z, press…). */
  magnitudes: z.array(z.string().check(z.regex(/^[a-z][a-z0-9_]*$/))).check(z.minLength(1)),
  valor: z.number().check(z.positive(), z.refine(Number.isFinite, "finite")),
  /** The magnitude's unit in the model (g, dps, µT, °C, hPa, %RH). */
  unidad: Text,
  /** Document, revision, table or section, and page. */
  cita: Text,
  /** Which datasheet figure it is and how it compares with the captures' settings. */
  como_se_calculo: Text,
});
export type RestTolerance = z.infer<typeof RestToleranceSchema>;

const ModuleShape = z.strictObject({
  $schema: z.optional(z.string()),
  id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/)),
  name: Text,
  /** Etapa 24.1: the section that shows it (absent: Universidad). Colegio shows colegio and ambos. */
  nivel: z.optional(NivelSchema),
  /** peripheral (Etapa 16.3): a part that is none of the others, as an I/O expander or a memory card. */
  // Línea T, T2b.3: "power", a source of energy with no signal of its own (a battery holder).
  kind: z.enum(["input", "sensor", "actuator", "display", "peripheral", "power"]),
  description: Text,
  bus: z.enum(MODULE_BUSES),
  /** What goes to a board pin: at least one, except for a source of energy. */
  signals: z.array(z.strictObject({ name: Text, needs: z.enum(SIGNAL_NEEDS), note: z.optional(Text) })),
  /** 7-bit addresses it can answer on; `default` is the usual strap, `select` says how to change it. */
  i2c: z.optional(
    z.strictObject({
      addresses: z.array(z.number().check(z.int(), z.minimum(0x08), z.maximum(0x77))).check(z.minLength(1)),
      default: z.number().check(z.int()),
      select: z.optional(Text),
    }),
  ),
  /** Supply range of the part itself (a breakout board may add a regulator: say so in `note`). */
  supply: z.optional(z.strictObject({ min: Volts, max: Volts, note: z.optional(Text) })),
  /**
   * Supply current in its modes, as the datasheet gives it (mA; a figure the document does not give
   * is left out, never estimated). `where` is the table or section of `datasheet` it comes from.
   */
  power: z.optional(
    z
      .array(
        z.strictObject({
          mode: Text,
          currentMa: z
            .strictObject({ min: z.optional(z.number()), typ: z.optional(z.number()), max: z.optional(z.number()) })
            .check(z.refine((c) => c.typ !== undefined || c.max !== undefined, "give typ or max")),
          where: Text,
        }),
      )
      .check(z.minLength(1)),
  ),
  /** The highest voltage its outputs drive into the board (an HC-SR04's echo is 5 V). */
  drives: z.optional(Volts),
  /** A generic part (a button, an LED) has no single datasheet: facts are the usual ones. */
  generic: z.boolean(),
  datasheet: z.nullable(
    z.strictObject({
      title: Text,
      url: z.url(),
      /** Where each fact comes from. */
      cite: z.array(z.strictObject({ what: Text, where: Text })).check(z.minLength(1)),
    }),
  ),
  /**
   * Etapa 23.1: what can hurt the part, the board or the student, shown highlighted wherever the part
   * appears (its page, the project). One sentence each.
   */
  safety: z.optional(z.array(Bilingual).check(z.minLength(1))),
  /** Etapa 23.1: facts not yet checked against a datasheet that could be read («por verificar»). */
  verify: z.optional(Bilingual),
  /**
   * Etapa 23.1: a load the board's pins or regulator cannot feed. `supply: "separate"` means its own
   * supply with a common GND; `perUnitMa` is per LED of a strip, at full white.
   */
  load: z.optional(
    z.strictObject({
      supply: z.enum(["separate", "board"]),
      peakMa: z.optional(z.number().check(z.positive())),
      perUnitMa: z.optional(z.number().check(z.positive())),
      why: Bilingual,
      /** Línea T, T2b.3: the leg the load's own supply goes to, and the volts it takes there. */
      motor: z.optional(z.strictObject({ pin: Text, min: Volts, max: Volts, /** T2c.2: the volts the motor itself is made for: above them, the PWM is limited. */ rated: z.optional(Volts) })),
    }),
  ),
  /**
   * Línea T, T2b.3: a source of energy: its nominal voltage, and the highest it gives (fresh cells, or
   * a cell just charged), with the names of its two legs. `switch`: it has one.
   */
  source: z.optional(
    z.strictObject({
      volts: Volts,
      /** Línea T, T2c.1: nearly empty (absent: the nominal one), the most current it gives, and a LiPo's cells. */
      min: z.optional(Volts),
      max: Volts,
      maxAmps: z.optional(z.number().check(z.positive())),
      cells: z.optional(z.number().check(z.int(), z.minimum(1), z.maximum(3))),
      plus: Text,
      minus: Text,
      switch: z.boolean(),
    }),
  ),
  /**
   * Etapa 23.1: an input whose high threshold is a fraction of the part's own supply (VIH = 0.7·VDD
   * on a WS2812B at 5 V is 3.5 V: a 3.3 V board's high is below it).
   */
  inputHigh: z.optional(z.strictObject({ ratio: z.number().check(z.positive(), z.lte(1)), supply: Volts, where: Text })),
  /** Etapa 23.1: boards that already carry the part (their explorer point, and how it is driven). */
  onboard: z.optional(z.array(z.strictObject({ board: Text, point: Text, how: Bilingual })).check(z.minLength(1))),
  simulation: z.strictObject({
    model: z.enum(SENSOR_MODELS),
    /** Etapa 23.2: sim-core's behaviour model for the part, when it has one. */
    part: z.optional(z.enum(PART_MODELS)),
    /** Engines where the part works today, with the student changing its value from the interface. */
    engines: z.array(z.enum(SIM_ENGINES)),
    note: z.optional(Text),
  }),
  /** Etapa 21.1: datasheet tolerances for the verdict of a model at rest; one entry per magnitude. */
  tolerancias_reposo: z.optional(
    z.array(RestToleranceSchema).check(
      z.minLength(1),
      z.refine((ts) => {
        const all = ts.flatMap((t) => t.magnitudes);
        return new Set(all).size === all.length;
      }, "each magnitude in one tolerance only"),
    ),
  ),
});

/** Only a source has no signals, and every source is of the kind "power". */
export const ModulePackSchema = ModuleShape.check(
  z.refine((m) => m.signals.length > 0 || m.source !== undefined, { path: ["signals"], message: "a part with no source needs a signal" }),
  z.refine((m) => (m.kind === "power") === (m.source !== undefined), { path: ["kind"], message: "a source is of the kind power" }),
);
export type ModulePack = z.infer<typeof ModulePackSchema>;
