import type { CircuitPack, CircuitPart } from "@firmlab/pack-schema/circuit";
import { type BootRun, simulateBoot } from "@firmlab/sim-core/circuit";
import type { ModulePack } from "@firmlab/pack-schema/module";

// Línea P, P4.3: the least an ESP32-S3-WROOM-1 needs to start and be programmed, as choices the
// student makes one by one. `review` says what is missing or wrong, each rule with its source;
// `minimalCircuit` is the circuit those choices make (schematic, KiCad file and parts list), and
// `bootOf` how it starts (sim-core/circuit). Pure: the page only draws it.

/** The module's variants by what changes for its pins: the memory inside. */
export const WROOM_VARIANTS = ["quad", "octal", "octal18"] as const;
export type WroomVariant = (typeof WROOM_VARIANTS)[number];
/** Which part numbers each one is (data sheet v1.8, table 1-1). */
export const VARIANT_PARTS: Readonly<Record<WroomVariant, string>> = { quad: "N4 · N8 · N16 · H4 · N4R2 · N8R2 · N16R2", octal: "N4R8 · N8R8 · N16R8", octal18: "N16R16VA" };

export const CHOICES = {
  variant: WROOM_VARIANTS,
  regulator: ["none", "mcp1700", "ap2112k"],
  bulk: ["none", "1u", "10u", "22u"],
  near: ["none", "100n"],
  rise: ["1", "10", "50"],
  enR: ["none", "1k", "10k", "100k"],
  enC: ["none", "100n", "1u", "10u"],
  reset: ["none", "button"],
  boot: ["none", "button"],
  io0R: ["none", "10k"],
  io0C: ["none", "100n", "10u"],
  io46: ["open", "low", "high"],
  io45: ["open", "high"],
  usbR: ["none", "0", "22", "33", "1k"],
  usbPins: ["straight", "crossed"],
  cc: ["none", "one", "both"],
  esd: ["none", "usblc6"],
  txR: ["none", "499"],
  antenna: ["edge", "inside"],
  i2c: ["8-9", "36-37", "19-20", "47-48"],
} as const satisfies Readonly<Record<string, readonly string[]>>;
export type ChoiceId = keyof typeof CHOICES;
export type Design = { readonly [K in ChoiceId]: (typeof CHOICES)[K][number] };

/** What the page asks for, step by step. */
export const STEPS = [
  { id: "power", choices: ["regulator", "bulk", "near", "rise"] },
  { id: "reset", choices: ["enR", "enC", "reset"] },
  { id: "strap", choices: ["io0R", "io0C", "boot", "io46", "io45"] },
  { id: "usb", choices: ["cc", "esd", "usbPins", "usbR", "txR"] },
  { id: "pins", choices: ["variant", "i2c", "antenna"] },
] as const satisfies readonly { readonly id: string; readonly choices: readonly ChoiceId[] }[];
export type StepId = (typeof STEPS)[number]["id"];

/** Nothing placed yet: the module on its own. */
export const EMPTY: Design = {
  variant: "octal", regulator: "none", bulk: "none", near: "none", rise: "1", enR: "none", enC: "none", reset: "none", boot: "none", io0R: "none", io0C: "none",
  io46: "open", io45: "open", usbR: "none", usbPins: "straight", cc: "none", esd: "none", txR: "none", antenna: "inside", i2c: "8-9",
};
/** Espressif's own recommendations, all of them. */
export const RECOMMENDED: Design = {
  variant: "octal", regulator: "ap2112k", bulk: "10u", near: "100n", rise: "1", enR: "10k", enC: "1u", reset: "button", boot: "button", io0R: "10k", io0C: "none",
  io46: "open", io45: "open", usbR: "22", usbPins: "straight", cc: "both", esd: "usblc6", txR: "499", antenna: "edge", i2c: "8-9",
};

export const parseDesign = (raw: Readonly<Record<string, string>>, base: Design = EMPTY): Design =>
  Object.fromEntries(Object.entries(CHOICES).map(([id, options]) => [id, (options as readonly string[]).includes(raw[id] ?? "") ? raw[id] : base[id as ChoiceId]])) as unknown as Design;

/** Divided by a whole number, so that "10u" is 10e-6 exactly. */
const DIVIDE: Readonly<Record<string, number>> = { "": 1, k: 1e-3, u: 1e6, n: 1e9, p: 1e12 };
/** "100n" → 1e-7; "10k" → 10 000; "none" → null. */
export function amount(value: string): number | null {
  const m = /^(\d+(?:\.\d+)?)([pnuk]?)$/.exec(value);
  return m ? Number(m[1]) / (DIVIDE[m[2] ?? ""] ?? 1) : null;
}

// ── The rules ────────────────────────────────────────────────────────────────────────────────

export type Level = "error" | "warning";
export interface Finding {
  readonly id: string;
  readonly step: StepId;
  readonly level: Level;
  /** The choices that settle it. */
  readonly fix: readonly ChoiceId[];
  readonly source: SourceId;
  readonly values?: Readonly<Record<string, number>>;
}

/** Where each rule is written. */
export const SOURCES = {
  checklist: { title: "ESP32-S3 Hardware Design Guidelines, Schematic Checklist (Espressif)", url: "https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/schematic-checklist.html" },
  layout: { title: "ESP32-S3 Hardware Design Guidelines, PCB Layout Design (Espressif)", url: "https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/pcb-layout-design.html" },
  module: { title: "ESP32-S3-WROOM-1 & WROOM-1U Datasheet v1.8 (Espressif)", url: "https://www.espressif.com/sites/default/files/documentation/esp32-s3-wroom-1_wroom-1u_datasheet_en.pdf" },
  mcp1700: { title: "MCP1700 (Microchip), p. 1: 250 mA", url: "https://ww1.microchip.com/downloads/en/DeviceDoc/MCP1700-Data-Sheet-20001826F.pdf" },
  usbc: { title: "USB Type-C Cable and Connector Specification, 4.5.1: Rd = 5.1 kΩ on each CC", url: "https://www.usb.org/usb-type-cr-cable-and-connector-specification" },
} as const;
export type SourceId = keyof typeof SOURCES;

/** What the regulator gives (A): AP2112 p. 1, 600 mA; MCP1700 p. 1, 250 mA. */
export const REGULATOR_AMPS = { none: 0, mcp1700: 0.25, ap2112k: 0.6 } as const;
/** The module asks for a supply of at least this (data sheet v1.8, table 6-2). */
export const SUPPLY_AMPS = 0.5;
/** Its peak while it transmits Wi-Fi (table 6-4). */
export const WIFI_PEAK_AMPS = 0.355;

export function review(d: Design): Finding[] {
  const out: Finding[] = [];
  const add = (step: StepId, id: string, level: Level, source: SourceId, fix: readonly ChoiceId[], values?: Finding["values"]) => out.push({ id, step, level, source, fix, ...(values ? { values } : {}) });
  // Supply
  if (d.regulator === "none") add("power", "noSupply", "error", "checklist", ["regulator"]);
  else if (REGULATOR_AMPS[d.regulator] < SUPPLY_AMPS) add("power", "weakSupply", "error", "mcp1700", ["regulator"], { has: REGULATOR_AMPS[d.regulator] * 1000, needs: SUPPLY_AMPS * 1000, peak: WIFI_PEAK_AMPS * 1000 });
  if ((amount(d.bulk) ?? 0) < 10e-6) add("power", "noBulk", "error", "checklist", ["bulk"]);
  if (d.near === "none") add("power", "noNear", "error", "checklist", ["near"]);
  // Reset: the numbers come from the simulation of these very values.
  const boot = bootOf(d);
  if (d.enR === "none") add("reset", "enFloating", "error", "checklist", ["enR"]);
  else if (boot.faults.includes("enNeverHigh")) add("reset", "enSlow", "error", "module", ["enR", "enC"]);
  else if (boot.faults.includes("enBeforeRails")) add("reset", Number(d.rise) >= 10 && d.enC !== "none" ? "slowRails" : "enBeforeRails", "error", "module", ["enC", "enR", "rise"], { ms: Number(d.rise) });
  if (d.enR !== "none" && (d.enR !== "10k" || d.enC !== "1u") && !boot.faults.includes("enBeforeRails") && !boot.faults.includes("enNeverHigh"))
    add("reset", "enUnusual", "warning", "checklist", ["enR", "enC"], { ms: Math.round((boot.releasedAt ?? 0) * 1000) });
  if (d.reset === "none") add("reset", "noReset", "warning", "module", ["reset"]);
  // Strapping pins
  if (d.io0R === "none") add("strap", "io0Weak", "warning", "checklist", ["io0R"]);
  const slow0 = boot.starts[0];
  if (d.io0C === "10u") add("strap", "io0Capacitor", "error", "checklist", ["io0C"], { volts: Math.round((slow0?.gpio0 ?? 0) * 100) / 100 });
  else if (d.io0C === "100n") add("strap", "io0SmallCapacitor", "warning", "checklist", ["io0C"]);
  if (d.boot === "none") add("strap", "noBoot", "warning", "module", ["boot"]);
  if (d.io46 === "high") add("strap", "io46High", "error", "module", ["io46"]);
  // The modules with PSRAM have the flash's voltage fixed by eFuse: GPIO45 does not move it (data sheet v1.8, chapter 9).
  if (d.io45 === "high") add("strap", d.variant === "quad" ? "io45High" : "io45NoEffect", d.variant === "quad" ? "error" : "warning", "module", ["io45"]);
  // USB and the serial port
  if (d.cc === "none") add("usb", "noCc", "error", "usbc", ["cc"]);
  else if (d.cc === "one") add("usb", "oneCc", "error", "usbc", ["cc"]);
  if (d.usbPins === "crossed") add("usb", "usbCrossed", "error", "module", ["usbPins"]);
  if (d.usbR === "none") add("usb", "usbOpen", "error", "module", ["usbR"]);
  else if (d.usbR === "0") add("usb", "usbNoSeries", "warning", "checklist", ["usbR"]);
  else if (d.usbR === "1k") add("usb", "usbTooMuch", "error", "checklist", ["usbR"]);
  if (d.esd === "none") add("usb", "noEsd", "warning", "checklist", ["esd"]);
  if (d.txR === "none") add("usb", "noTxR", "warning", "checklist", ["txR"]);
  // Pins and the antenna
  if (d.i2c === "36-37" && d.variant !== "quad") add("pins", "psramPins", "error", "module", ["i2c", "variant"]);
  if (d.i2c === "47-48" && d.variant === "octal18") add("pins", "pins18", "error", "module", ["i2c", "variant"]);
  if (d.i2c === "19-20") add("pins", "usbPinsTaken", "error", "module", ["i2c"]);
  if (d.antenna === "inside") add("pins", "antenna", "error", "layout", ["antenna"]);
  return out;
}

/** Which pads to leave alone, by variant: the table of the board's page. */
export function padNotes(variant: WroomVariant): ReadonlyMap<string, "strap" | "usb" | "uart" | "psram" | "volts18"> {
  const out = new Map<string, "strap" | "usb" | "uart" | "psram" | "volts18">([
    ...["0", "3", "45", "46"].map((p) => [p, "strap"] as const),
    ...["19", "20"].map((p) => [p, "usb"] as const),
    ...["43", "44"].map((p) => [p, "uart"] as const),
  ]);
  if (variant !== "quad") for (const p of ["35", "36", "37"]) out.set(p, "psram");
  if (variant === "octal18") for (const p of ["47", "48"]) out.set(p, "volts18");
  return out;
}

// ── The start ────────────────────────────────────────────────────────────────────────────────

export type Press = "nothing" | "boot" | "bootReset";
/** The buttons in the simulation (s): BOOT held from the start, or BOOT held while RESET is pressed. */
export const PRESS = { bootFrom: 0.1, resetFrom: 0.12, resetTo: 0.17, bootTo: 0.3 } as const;

export function bootOf(d: Design, press: Press = "nothing"): BootRun {
  const both = press === "bootReset";
  const slow = Number(d.rise) / 1000 + 4 * (amount(d.enR) ?? 0) * (amount(d.enC) ?? 0);
  return simulateBoot({
    vdd: 3.3,
    riseS: Number(d.rise) / 1000,
    enOhms: amount(d.enR),
    enFarads: amount(d.enC),
    ...(both && d.reset === "button" ? { enHeld: (t: number) => t >= PRESS.resetFrom && t < PRESS.resetTo } : {}),
    gpio0: {
      ...(amount(d.io0R) ? { up: amount(d.io0R) ?? 0 } : {}),
      ...(amount(d.io0C) ? { farads: amount(d.io0C) ?? 0 } : {}),
      ...(d.boot === "button" && press !== "nothing" ? { held: (t: number) => (both ? t >= PRESS.bootFrom && t < PRESS.bootTo : true) } : {}),
    },
    gpio46: d.io46 === "high" ? { up: 10_000 } : d.io46 === "low" ? { down: 10_000 } : {},
    gpio45: d.io45 === "high" ? { up: 10_000 } : {},
    untilS: both ? 0.4 : Math.min(1, Math.max(0.05, slow)),
  });
}

// ── The circuit ──────────────────────────────────────────────────────────────────────────────

const ohms = (v: string) => (/k$/.test(v) ? v : `${v}R`);

/** A catalogue chip with what its data sheet asks for around it (forms.chip.needs), on the 3.3 V rail. */
export function chipGroup(module: ModulePack, refs: { chip: string; cap: () => string }, sda: string, scl: string): CircuitPart[] {
  const chip = module.forms?.chip;
  if (!chip) return [];
  const nets: Record<string, string> = {};
  for (const p of chip.pins) {
    if (p.net === "gnd") nets[p.num] = "GND";
    else if (p.net === "supply" || p.net === "io") nets[p.num] = "+3V3";
    else if (p.signal) nets[p.num] = /^(SDA|SDx|SDI)/i.test(p.signal) ? sda : scl;
  }
  const caps: CircuitPart[] = [];
  for (const n of chip.needs) {
    if (n.kind === "tie") nets[n.pin] = n.to === "gnd" ? "GND" : "+3V3";
    else if (n.kind === "address") nets[n.pin] = n.straps[0]?.to === "gnd" ? "GND" : "+3V3";
    else if (n.kind === "decoupling") caps.push({ ref: refs.cap(), kind: "C", value: n.value, a: nets[n.pin] ?? "+3V3", b: "GND" });
  }
  return [{ ref: refs.chip, chip: `module:${module.id}`, nets }, ...caps];
}

const PINS_I2C: Readonly<Record<Design["i2c"], readonly [string, string]>> = { "8-9": ["IO8", "IO9"], "36-37": ["IO36", "IO37"], "19-20": ["USB_D-", "USB_D+"], "47-48": ["IO47", "IO48"] };

/** The two sensors that P4.5's node adds, as chips. */
export const NODE_SENSORS = ["bme688", "bmi270"] as const;
/** The circuit of a design; with `sensors`, the whole node (P4.5): a BME688 and a BMI270 as chips. */
export function minimalCircuit(d: Design, sensors: readonly ModulePack[] = []): CircuitPack {
  const count: Record<string, number> = {};
  const ref = (prefix: string) => `${prefix}${(count[prefix] = (count[prefix] ?? 0) + 1)}`;
  const two = (kind: Extract<CircuitPart, { kind: string }>["kind"], value: string, a: string, b: string): CircuitPart => ({ ref: ref(kind === "SW" ? "SW" : kind), kind, value, a, b });
  const groups: CircuitPack["groups"] = [];
  // The connector: 5 V in, and the two data lines.
  const [dm, dp] = d.usbPins === "straight" ? ["USB_DM", "USB_DP"] : ["USB_DP", "USB_DM"];
  const vbus = "VBUS";
  groups.push({
    id: "usb",
    title: { en: "USB-C: 5 V and data", es: "USB-C: 5 V y datos" },
    parts: [
      { ref: ref("J"), chip: "usb-c", nets: { VBUS: vbus, GND: "GND", SHIELD: "GND", CC1: "CC1", CC2: "CC2", "D+": "CON_DP", "D-": "CON_DM" } },
      ...(d.cc !== "none" ? [two("R", "5.1k", "CC1", "GND")] : []),
      ...(d.cc === "both" ? [two("R", "5.1k", "CC2", "GND")] : []),
    ],
  });
  if (d.esd === "usblc6")
    groups.push({
      id: "esd",
      title: { en: "Protection of the USB lines", es: "Protección de las líneas USB" },
      parts: [{ ref: ref("U"), chip: "usblc6", nets: { "1": "CON_DM", "6": "CON_DM", "3": "CON_DP", "4": "CON_DP", GND: "GND", VBUS: vbus } }],
    });
  if (d.regulator !== "none") {
    const ldo = d.regulator === "ap2112k";
    groups.push({
      id: "supply",
      title: { en: "3.3 V regulator", es: "Regulador de 3,3 V" },
      parts: [{ ref: ref("U"), chip: ldo ? "ap2112k-3.3" : "mcp1700-3.3", nets: ldo ? { VIN: vbus, EN: vbus, GND: "GND", VOUT: "+3V3" } : { VI: vbus, GND: "GND", VO: "+3V3" } }, two("C", "1u", vbus, "GND"), two("C", "1u", "+3V3", "GND")],
    });
  }
  // The module with what goes on its pins.
  const nets: Record<string, string> = { "3V3": "+3V3", GND: "GND", EN: "EN", IO0: "BOOT" };
  const parts: CircuitPart[] = [];
  if (d.bulk !== "none") parts.push(two("C", d.bulk, "+3V3", "GND"));
  if (d.near !== "none") parts.push(two("C", d.near, "+3V3", "GND"));
  if (d.enR !== "none") parts.push(two("R", d.enR, "+3V3", "EN"));
  if (d.enC !== "none") parts.push(two("C", d.enC, "EN", "GND"));
  if (d.reset === "button") parts.push(two("SW", "RESET", "EN", "GND"));
  if (d.io0R !== "none") parts.push(two("R", d.io0R, "+3V3", "BOOT"));
  if (d.io0C !== "none") parts.push(two("C", d.io0C, "BOOT", "GND"));
  if (d.boot === "button") parts.push(two("SW", "BOOT", "BOOT", "GND"));
  if (d.io46 !== "open") {
    nets["IO46"] = "IO46";
    parts.push(d.io46 === "high" ? two("R", "10k", "+3V3", "IO46") : two("R", "10k", "IO46", "GND"));
  }
  if (d.io45 === "high") {
    nets["IO45"] = "IO45";
    parts.push(two("R", "10k", "+3V3", "IO45"));
  }
  if (d.usbR !== "none") {
    nets["USB_D-"] = "USB_DM";
    nets["USB_D+"] = "USB_DP";
    parts.push(two("R", ohms(d.usbR), dm, "CON_DM"), two("R", ohms(d.usbR), dp, "CON_DP"));
  }
  nets["TXD0"] = d.txR === "499" ? "U0TX" : "TX";
  nets["RXD0"] = "RX";
  if (d.txR === "499") parts.push(two("R", "499R", "U0TX", "TX"));
  if (sensors.length) {
    const [sda, scl] = PINS_I2C[d.i2c];
    nets[sda] = "SDA";
    nets[scl] = "SCL";
    parts.push(two("R", "4.7k", "+3V3", "SDA"), two("R", "4.7k", "+3V3", "SCL"));
  }
  groups.push({ id: "module", title: { en: "The module, its reset and its boot", es: "El módulo, su reset y su arranque" }, parts: [{ ref: ref("U"), chip: "wroom-1", nets }, ...parts] });
  groups.push({ id: "uart", title: { en: "Serial port, for the first download", es: "Puerto serie, para la primera descarga" }, parts: [{ ref: ref("J"), chip: "uart-header", nets: { "1": "+3V3", "2": "TX", "3": "RX", "4": "GND" } }] });
  for (const m of sensors) {
    const chip = m.forms?.chip;
    if (!chip) continue;
    groups.push({ id: m.id, title: { en: `${chip.mpn} as a chip`, es: `${chip.mpn} como chip` }, parts: chipGroup(m, { chip: ref("U"), cap: () => ref("C") }, "SDA", "SCL") });
  }
  return { id: sensors.length ? "wroom-node" : "wroom-minimal", title: sensors.length ? { en: "A complete node with the ESP32-S3-WROOM-1", es: "Un nodo completo con el ESP32-S3-WROOM-1" } : { en: "The minimum circuit of the ESP32-S3-WROOM-1", es: "El circuito mínimo del ESP32-S3-WROOM-1" }, rails: { VBUS: 5, "+3V3": 3.3 }, groups };
}
