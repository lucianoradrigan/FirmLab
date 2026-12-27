import * as z from "zod/mini";
import { NivelSchema } from "./nivel.ts";

// Etapa 13.6: a part as a project uses it (packs/components/<id>/module.json), next to the
// component.json of the KiCad part search when there is one (same id, same datasheet header).
// What a project needs to place it on a board and check the wiring: its bus and signals, its I²C
// addresses, its supply and logic levels, the datasheet sections those facts come from, and the
// engines that can simulate it (Etapa 13.7).

/** How the part talks to the board. */
export const MODULE_BUSES = ["gpio", "adc", "pwm", "i2c", "spi", "onewire", "uart", "i2s"] as const;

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

/**
 * Línea P, P1: the part as a bare chip, next to the breakout every module.json describes. `pins` is
 * the package's table, by number; `needs` is what the data sheet asks for around it, one by one and
 * each with where it says so. A project puts them all and the student can take any of them out: the
 * checks then say what is missing. The firmware is the same in both forms.
 */
const NeedBase = {
  id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/)),
  /** Table, figure or section, and page, of `datasheet`. */
  where: Text,
};
const Farads = z.string().check(z.regex(/^\d+(\.\d+)?[pnu]$/));
export const ChipNeedSchema = z.discriminatedUnion("kind", [
  /** A capacitor from a supply pin to ground, next to it. */
  z.strictObject({ ...NeedBase, kind: z.literal("decoupling"), pin: Text, value: Farads }),
  /** A pin that only takes a capacitor to ground (an internal regulator, a charge pump). */
  z.strictObject({ ...NeedBase, kind: z.literal("capacitor"), pin: Text, value: Farads }),
  /** A pin that must be held at one level. */
  z.strictObject({ ...NeedBase, kind: z.literal("tie"), pin: Text, to: z.enum(["io", "gnd"]), why: Bilingual }),
  /** The pin that chooses the I²C address, and where it goes for each: a rail, or another signal. */
  z.strictObject({ ...NeedBase, kind: z.literal("address"), pin: Text, straps: z.array(z.strictObject({ address: z.number().check(z.int()), to: Text })).check(z.minLength(2)) }),
  /** An open-drain output, or a reset, that needs a resistor to the supply. */
  z.strictObject({ ...NeedBase, kind: z.literal("pullup"), pin: Text, ohms: z.number().check(z.positive()) }),
  /** The bus's own pull-ups: the project already puts them, once per bus. */
  z.strictObject({ ...NeedBase, kind: z.literal("i2c-pullups"), ohms: z.number().check(z.positive()) }),
  /** A supply lower than the board's: its regulator, with a capacitor at each side. */
  z.strictObject({ ...NeedBase, kind: z.literal("regulator"), pin: Text, mpn: Text, volts: Volts, capacitor: Farads, footprint: Text }),
]);
export type ChipNeed = z.infer<typeof ChipNeedSchema>;

const LibraryId = z.string().check(z.regex(/^[^:]+:[^:]+$/));
export const ChipFormSchema = z
  .strictObject({
    mpn: Text,
    package: Text,
    /** KiCad's own symbol and footprint; no symbol: KiCad 10 has none for this chip. */
    symbol: z.nullable(LibraryId),
    footprint: LibraryId,
    note: z.optional(Bilingual),
    pins: z
      .array(
        z.strictObject({
          num: Text,
          name: Text,
          type: z.enum(["input", "output", "bidirectional", "tri_state", "power_in", "passive"]),
          /** The part's signal on it, or the rail it takes; neither: one of the needs settles it. */
          signal: z.optional(Text),
          net: z.optional(z.enum(["supply", "io", "gnd", "open"])),
        }),
      )
      .check(z.minLength(2)),
    /** What each supply pin takes. */
    supplies: z.array(z.strictObject({ pin: Text, min: Volts, max: Volts, where: Text })).check(z.minLength(1)),
    /** The highest voltage its signals take. */
    inputs: z.strictObject({ max: Volts, where: Text }),
    needs: z.array(ChipNeedSchema).check(z.minLength(1)),
  })
  .check(
    z.refine((c) => new Set(c.pins.map((p) => p.num)).size === c.pins.length, "each pin number once"),
    z.refine((c) => new Set(c.needs.map((n) => n.id)).size === c.needs.length, "each need once"),
    z.refine((c) => [...c.needs.flatMap((n) => ("pin" in n ? [n.pin] : [])), ...c.supplies.map((s) => s.pin)].every((num) => c.pins.some((p) => p.num === num)), "a need or a supply names a pin that is not in the table"),
    z.refine((c) => c.pins.every((p) => (p.signal ? 1 : 0) + (p.net ? 1 : 0) <= 1), "a pin has a signal or a net, not both"),
    z.refine((c) => c.pins.every((p) => p.signal !== undefined || p.net !== undefined || c.needs.some((n) => "pin" in n && n.pin === p.num && n.kind !== "decoupling" && n.kind !== "regulator")), "a pin with no signal, no net and no need"),
  );
export type ChipForm = z.infer<typeof ChipFormSchema>;

/**
 * Línea P, P2: what the part's simulated device lets the page move and what it shows. `device` is a name
 * of sim-core's DEVICE_MODELS (a test keeps them together); `pins` renames its pins when they are not
 * called as the part's signals. A control of two options (`choices`) is a switch, not a slider.
 */
export const ModuleRunSchema = z.strictObject({
  device: Text,
  pins: z.optional(z.record(z.string(), Text)),
  options: z.optional(z.record(z.string(), z.number())),
  controls: z.optional(
    z
      .array(
        z.strictObject({
          id: Text,
          label: Bilingual,
          min: z.number(),
          max: z.number(),
          step: z.number().check(z.positive()),
          value: z.number(),
          unit: z.string(),
          choices: z.optional(z.array(Bilingual).check(z.minLength(2))),
        }).check(z.refine((c) => c.min < c.max && c.value >= c.min && c.value <= c.max, "a control's value lies between its ends")),
      )
      .check(z.minLength(1)),
  ),
  /** What it shows, by the name of the state's field. `as`: a screen, lines of text, coloured lights, digits. */
  shows: z
    .array(z.strictObject({ id: Text, label: Bilingual, unit: z.optional(z.string()), digits: z.optional(z.number()), as: z.optional(z.enum(["number", "flag", "text", "oled", "lcd", "tft", "matrix", "segments", "dial"])),
      /** What the state's words mean to the reader (an ESC that is "arming"). */ words: z.optional(z.record(z.string(), Bilingual)) }))
    .check(z.minLength(1)),
});
export type ModuleRun = z.infer<typeof ModuleRunSchema>;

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
  /** What goes to a board pin: at least one, except for a source of energy or a part no board drives. */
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
  /** Línea P, P2: why it is generic: what changes from one maker to another, or why no sheet could be cited. */
  genericWhy: z.optional(Bilingual),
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
      motor: z.optional(z.strictObject({ pin: Text, min: Volts, max: Volts, /** T2c.2: the volts the motor itself is made for: above them, the PWM is limited. */ rated: z.optional(Volts),
          /** Línea P, P2: the leg always shows in the schematic, and where the driver's own logic takes its supply: the board, or nowhere (an ESC). */
          logic: z.optional(z.enum(["board", "none"])) })),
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
    /** Línea P, P2: the device that runs next to the engine, with its controls and what it shows. */
    run: z.optional(ModuleRunSchema),
  }),
  /** Línea P, P1: the other form it comes in. Absent: only the module (breakout) of today. */
  forms: z.optional(z.strictObject({ chip: ChipFormSchema })),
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

/** Only a source has no signals, or a part fed by its own cell that no board drives (a balancer). Every source is of the kind "power". */
export const ModulePackSchema = ModuleShape.check(
  z.refine((m) => m.signals.length > 0 || m.source !== undefined || m.load?.motor?.logic === "none", { path: ["signals"], message: "a part with no source needs a signal" }),
  z.refine((m) => (m.kind === "power") === (m.source !== undefined), { path: ["kind"], message: "a source is of the kind power" }),
  z.refine((m) => !m.forms || m.signals.every((s) => m.forms?.chip.pins.some((p) => p.signal === s.name)), { path: ["forms"], message: "every signal needs a pin of the chip" }),
  z.refine((m) => !m.forms || m.forms.chip.pins.every((p) => p.signal === undefined || m.signals.some((s) => s.name === p.signal)), { path: ["forms"], message: "a pin of the chip names a signal the part does not have" }),
  z.refine(
    (m) => {
      const straps = m.forms?.chip.needs.flatMap((n) => (n.kind === "address" ? n.straps : [])) ?? [];
      return !straps.length || (m.i2c?.addresses ?? []).every((a) => straps.some((s) => s.address === a));
    },
    { path: ["forms"], message: "every I²C address needs its strap" },
  ),
);
export type ModulePack = z.infer<typeof ModulePackSchema>;
