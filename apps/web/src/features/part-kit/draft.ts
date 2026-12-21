import type { ModulePack, SIGNAL_NEEDS } from "@firmlab/pack-schema/module";
import type { USER_PART_BUSES } from "@firmlab/pack-schema/user-part";

// The Add-a-part wizard's form (#/parts/new) and the module.json it makes: plain strings while the
// reader types, turned into numbers and lists only here, so a half-typed value never jumps around.

export type Kind = ModulePack["kind"];
export type UserBus = (typeof USER_PART_BUSES)[number];
export type Need = (typeof SIGNAL_NEEDS)[number];

export const KINDS: readonly Kind[] = ["sensor", "actuator", "input", "display", "peripheral"];

export interface SignalRow {
  readonly name: string;
  readonly needs: Need;
  readonly note: string;
}

export interface PartForm {
  readonly name: string;
  readonly id: string;
  /** Whether the reader typed the id (else it follows the name). */
  readonly idEdited: boolean;
  readonly kind: Kind;
  readonly description: string;
  readonly bus: UserBus;
  readonly signals: readonly SignalRow[];
  /** I²C: the addresses it can answer on, as typed ("0x44, 0x45"). */
  readonly addresses: string;
  readonly defaultAddress: string;
  readonly addressSelect: string;
  readonly supplyMin: string;
  readonly supplyMax: string;
  readonly drives: string;
  readonly generic: boolean;
  readonly sheetTitle: string;
  readonly sheetUrl: string;
  readonly citeWhat: string;
  readonly citeWhere: string;
  /** One warning per line (the same text in both languages: the reader writes it once). */
  readonly safety: string;
}

/** The signal kinds a part on this bus may have (pack-schema user-part.ts refuses the rest). */
export function needsFor(bus: UserBus): readonly Need[] {
  const plain: Need[] = ["gpio-in", "gpio-out", "pwm", "adc"];
  if (bus === "i2c") return ["i2c-sda", "i2c-scl", ...plain];
  if (bus === "spi") return ["spi-sck", "spi-mosi", "spi-miso", "spi-cs", ...plain];
  return plain;
}

/** The usual signals of a part on a bus, to start from. */
export function templateSignals(bus: UserBus, kind: Kind): readonly SignalRow[] {
  const row = (name: string, needs: Need): SignalRow => ({ name, needs, note: "" });
  switch (bus) {
    case "i2c":
      return [row("SDA", "i2c-sda"), row("SCL", "i2c-scl")];
    case "spi":
      return [row("SCK", "spi-sck"), row("MOSI", "spi-mosi"), row("MISO", "spi-miso"), row("CS", "spi-cs")];
    case "pwm":
      return [row("PWM", "pwm")];
    case "adc":
      return [row("OUT", "adc")];
    case "gpio":
      return kind === "sensor" || kind === "input" ? [row("OUT", "gpio-in")] : [row("IN", "gpio-out")];
  }
}

export function emptyForm(): PartForm {
  return {
    name: "",
    id: "",
    idEdited: false,
    kind: "sensor",
    description: "",
    bus: "i2c",
    signals: templateSignals("i2c", "sensor"),
    addresses: "",
    defaultAddress: "",
    addressSelect: "",
    supplyMin: "3.3",
    supplyMax: "5",
    drives: "",
    generic: false,
    sheetTitle: "",
    sheetUrl: "",
    citeWhat: "",
    citeWhere: "",
    safety: "",
  };
}

/** An id from a name: "SHT31 humidity" → "sht31-humidity". */
export function slug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
}

/** A number as typed, with a decimal comma or point; NaN when it is not one. */
const volts = (v: string): number => (v.trim() === "" ? Number.NaN : Number(v.trim().replace(",", ".")));

/** "0x44, 69" → [68, 69]; a token that is not a number stays NaN (the checks report it). */
export function parseAddresses(text: string): number[] {
  return text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((t) => (/^0x[0-9a-f]+$/i.test(t) ? Number.parseInt(t, 16) : /^\d+$/.test(t) ? Number.parseInt(t, 10) : Number.NaN));
}

/** The module.json the form describes (its checks: checkUserPart in pack-schema). */
export function partOf(form: PartForm): Record<string, unknown> {
  const part: Record<string, unknown> = {
    id: form.id,
    name: form.name.trim(),
    kind: form.kind,
    description: form.description.trim(),
    bus: form.bus,
    signals: form.signals.map((s) => ({ name: s.name.trim(), needs: s.needs, ...(s.note.trim() ? { note: s.note.trim() } : {}) })),
  };
  if (form.bus === "i2c") {
    const addresses = parseAddresses(form.addresses);
    const chosen = parseAddresses(form.defaultAddress)[0];
    part.i2c = {
      addresses,
      default: chosen ?? addresses[0] ?? Number.NaN,
      ...(form.addressSelect.trim() ? { select: form.addressSelect.trim() } : {}),
    };
  }
  if (form.supplyMin.trim() !== "" || form.supplyMax.trim() !== "") part.supply = { min: volts(form.supplyMin), max: volts(form.supplyMax) };
  if (form.drives.trim() !== "") part.drives = volts(form.drives);
  part.generic = form.generic;
  part.datasheet =
    form.generic && form.sheetUrl.trim() === ""
      ? null
      : {
          title: form.sheetTitle.trim(),
          url: form.sheetUrl.trim(),
          cite: [{ what: form.citeWhat.trim(), where: form.citeWhere.trim() }],
        };
  const safety = form.safety
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (safety.length > 0) part.safety = safety.map((line) => ({ en: line, es: line }));
  part.simulation = { model: "none", engines: [] };
  return part;
}

/** The file to put in packs/components/<id>/module.json, with its schema for editors. */
export function moduleJson(part: Record<string, unknown>): string {
  return `${JSON.stringify({ $schema: "../../../packages/pack-schema/schema/module.schema.json", ...part }, null, 2)}\n`;
}
