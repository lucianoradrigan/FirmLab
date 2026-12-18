import * as z from "zod/mini";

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

/** How the part's behaviour is described once for every engine (Etapa 13.7). */
export const SENSOR_MODELS = ["analog", "digital-in", "digital-out", "pulse", "i2c-registers", "none"] as const;

const Text = z.string().check(z.minLength(1));
const Volts = z.number().check(z.positive());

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

export const ModulePackSchema = z.strictObject({
  $schema: z.optional(z.string()),
  id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/)),
  name: Text,
  /** peripheral (Etapa 16.3): a part that is none of the others, as an I/O expander or a memory card. */
  kind: z.enum(["input", "sensor", "actuator", "display", "peripheral"]),
  description: Text,
  bus: z.enum(MODULE_BUSES),
  signals: z
    .array(z.strictObject({ name: Text, needs: z.enum(SIGNAL_NEEDS), note: z.optional(Text) }))
    .check(z.minLength(1)),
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
  simulation: z.strictObject({
    model: z.enum(SENSOR_MODELS),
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

export type ModulePack = z.infer<typeof ModulePackSchema>;
