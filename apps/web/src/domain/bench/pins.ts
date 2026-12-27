// Etapa 28B.1: the pins a part's 3D model must carry, named as the netlist names them
// (domain/schematic/netlist.ts): the module's signals, plus what the netlist adds for the supply
// and ground. Kept beside the netlist's own rule and tested against it. Alias-free: the installer
// (tools/models/instalar-piezas.ts) imports it under Node.

/**
 * Línea P, P2: the drivers with a leg of their own for what they move, that always shows (their module's
 * `load.motor.pin`), and whether they also take the board's logic supply. A test keeps them equal to
 * the modules (domain/parts/catalog-parts.test.ts).
 */
export const DRIVERS: Readonly<Record<string, { readonly pin: string; readonly logic: boolean }>> = {
  "encoder-motor": { pin: "VM", logic: true },
  "stepper-nema17": { pin: "VMOT", logic: true },
  "esc-brushless": { pin: "VBAT", logic: false },
  mosfet: { pin: "VM", logic: false },
  "bus-servo": { pin: "VM", logic: true },
  // P3
  drv8833: { pin: "VM", logic: false },
  l298n: { pin: "VM", logic: false },
  drv8825: { pin: "VMOT", logic: false },
  tmc2209: { pin: "VMOT", logic: true },
  "solenoid-5v": { pin: "VM", logic: false },
  "water-pump-5v": { pin: "VM", logic: false },
  "fan-4wire": { pin: "VM", logic: false },
  // Línea P, P5: a charger, a gauge or a monitor has a leg on the cell itself. Its own supply comes by its connector, or is the cell.
  mcp73831: { pin: "BAT", logic: false },
  tp4056: { pin: "BAT", logic: false },
  bq24074: { pin: "BAT", logic: false },
  bq25895: { pin: "BAT", logic: false },
  bq25887: { pin: "BAT", logic: false },
  bq76920: { pin: "BAT", logic: false },
  max17048: { pin: "CELL", logic: false },
  hy2213: { pin: "CELL", logic: false },
};
/** P5: the ones whose leg only goes to a lithium cell or pack, never to another source. */
export const NEEDS_CELL: ReadonlySet<string> = new Set(["mcp73831", "tp4056", "bq24074", "bq25895", "bq25887", "bq76920", "max17048", "hy2213"]);

/** The supply legs that go to ground, by the name they carry. */
export const GROUND_LEGS: ReadonlySet<string> = new Set(["GND", "K", "2", "3", "COM"]);

/** The supply and ground pins netlist.ts adds to a part of this module. */
export function supplyPins(module: string): readonly string[] {
  const source = SOURCE_PINS[module];
  if (source) return [source.plus, source.minus];
  if (CONVERTERS[module]) return [CONVERTERS[module].input, CONVERTERS[module].output, "GND"];
  if (module === "led" || module === "led-rgb") return ["K"];
  if (module === "button") return ["2"];
  if (module === "limit-switch") return ["COM"];
  if (module === "potentiometer") return ["1", "3"];
  if (module === "ldr") return ["1"];
  const driver = DRIVERS[module];
  if (driver) return driver.logic ? ["VCC", driver.pin, "GND"] : [driver.pin, "GND"];
  return ["VCC", "GND"];
}

/**
 * Línea T, T2b.3: the leg that takes a motor's own supply (its module's `load.motor.pin`), and a
 * source's two legs. In a project with a battery holder the motor goes to it, not to the board.
 */
export const MOTOR_PIN: Readonly<Record<string, string>> = {
  "dc-motor": "VM",
  "stepper-28byj48": "VCC",
  "buck-5v": "VIN",
  tps61023: "VIN",
  ap2112k: "VIN",
  tps63020: "VIN",
  ...Object.fromEntries(Object.entries(DRIVERS).map(([m, d]) => [m, d.pin])),
};
export const SOURCE_PINS: Readonly<Record<string, { readonly plus: string; readonly minus: string; /** P5: lithium cells: what a charger or a gauge goes on. */ readonly cell: boolean }>> = {
  "battery-3aa": { plus: "PLUS", minus: "GND", cell: false },
  "lipo-1s": { plus: "PLUS", minus: "GND", cell: true },
  "lipo-2s": { plus: "PLUS", minus: "GND", cell: true },
  "lipo-3s": { plus: "PLUS", minus: "GND", cell: true },
  // Línea P, P5
  "cell-18650": { plus: "PLUS", minus: "GND", cell: true },
  "dw01a-protection": { plus: "P+", minus: "P-", cell: true },
  "usb-c-5v": { plus: "VBUS", minus: "GND", cell: false },
  bq51013b: { plus: "OUT", minus: "GND", cell: false },
};
/** The source that feeds what has a supply of its own: the cells if there are any, before a USB or a wireless one. */
export const firstSource = <P extends { readonly module: string }>(parts: readonly P[]): P | undefined => parts.find((p) => SOURCE_PINS[p.module]?.cell) ?? parts.find((p) => SOURCE_PINS[p.module]);
/** Whether that source may go to this part's leg. */
export const suits = (source: string | undefined, module: string): boolean => source !== undefined && (!NEEDS_CELL.has(module) || SOURCE_PINS[source]?.cell === true);
/**
 * Línea T, T2c.1: a regulator takes a battery at its input, as a motor does. The ones of 5 V feed from
 * their output the loads of 5 V that have a supply of their own; Línea P, P5: the ones of 3.3 V, a
 * circuit of yours: nothing in the project hangs from them by itself.
 */
export const CONVERTERS: Readonly<Record<string, { readonly input: string; readonly output: string; readonly five: boolean }>> = {
  "buck-5v": { input: "VIN", output: "VOUT", five: true },
  tps61023: { input: "VIN", output: "VOUT", five: true },
  ap2112k: { input: "VIN", output: "VOUT", five: false },
  tps63020: { input: "VIN", output: "VOUT", five: false },
};
export const isFiveVolt = (module: string): boolean => CONVERTERS[module]?.five === true;
export const ON_REGULATOR: ReadonlySet<string> = new Set(["servo", "servo-continuous", "ws2812b-strip", "stepper-28byj48"]);

/** Netlist pins the real part has no leg for (the netlist gives every other part VCC and GND). */
export const NO_LEG: Readonly<Record<string, readonly string[]>> = {
  "buzzer-passive": ["VCC"],
  "buzzer-active": ["VCC"],
  "keypad-4x4": ["VCC", "GND"],
};

/** Legs a part really has beyond the netlist's pins. */
export const EXTRA_LEGS: Readonly<Record<string, readonly string[]>> = {
  button: ["OUT_B", "2_B"],
  // Línea T, T2.2: the driver's motor supply.
  "dc-motor": ["VM"],
  // Línea P, P2: the ESC's own 5 V (its BEC) goes nowhere; the PCA9685's output enable and its servos' supply.
  "esc-brushless": ["VCC"],
  pca9685: ["OE", "V+"],
  // Línea P, P3
  bh1750: ["ADDR"],
  vl53l0x: ["GPIO1", "XSHUT"],
  ads1115: ["ADDR", "ALRT", "A0", "A1", "A2", "A3"],
  "limit-switch": ["NO"],
  "mq-2": ["DO"],
  inmp441: ["L/R"],
  "apds-9960": ["INT"],
  max30102: ["INT"],
  tmc2209: ["MS1", "MS2"],
  max98357a: ["GAIN", "SD"],
  ili9341: ["LED", "MISO"],
  rfm95w: ["DIO0"],
  "neo-6m": ["RX"],
  // P5: what the USB-C negotiator gives, that goes to a charger; a middle tap; what the protection hangs on.
  stusb4500: ["VBUS"],
  bq25887: ["MID"],
  bq76920: ["VC1", "VC2"],
  "dw01a-protection": ["B+", "B-"],
  ap2112k: ["EN"],
  tps63020: ["EN"],
  tps61023: ["EN"],
};

/** Models that are not catalogue parts, and their pins. */
export const OWN_PINS: Readonly<Record<string, { readonly required: readonly string[]; readonly allowed?: readonly string[] }>> = {
  resistor: { required: ["1", "2"] },
  "jumper-pin": { required: ["TIP"] },
  "lcd-16x2": { required: ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "K"] },
  "protoboard-830": { required: [] },
  "protoboard-400": { required: [] },
};

/** The legs a part's model must have: its signals and the netlist's supply pins it really has. */
export function legsOf(module: string, signals: readonly string[]): { required: string[]; allowed: string[] } {
  const no = new Set(NO_LEG[module] ?? []);
  return { required: [...signals, ...supplyPins(module)].filter((p) => !no.has(p)), allowed: [...(EXTRA_LEGS[module] ?? [])] };
}
