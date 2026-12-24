// Etapa 28B.1: the pins a part's 3D model must carry, named as the netlist names them
// (domain/schematic/netlist.ts): the module's signals, plus what the netlist adds for the supply
// and ground. Kept beside the netlist's own rule and tested against it. Alias-free: the installer
// (tools/models/instalar-piezas.ts) imports it under Node.

/** The supply and ground pins netlist.ts adds to a part of this module. */
export function supplyPins(module: string): readonly string[] {
  if (SOURCE_PINS[module]) return ["PLUS", "GND"];
  if (module === REGULATOR) return ["VIN", "VOUT", "GND"];
  if (module === "led" || module === "led-rgb") return ["K"];
  if (module === "button") return ["2"];
  if (module === "potentiometer") return ["1", "3"];
  if (module === "ldr") return ["1"];
  return ["VCC", "GND"];
}

/**
 * Línea T, T2b.3: the leg that takes a motor's own supply (its module's `load.motor.pin`), and a
 * source's two legs. In a project with a battery holder the motor goes to it, not to the board.
 */
export const MOTOR_PIN: Readonly<Record<string, string>> = { "dc-motor": "VM", "stepper-28byj48": "VCC", "buck-5v": "VIN" };
export const SOURCE_PINS: Readonly<Record<string, { readonly plus: string; readonly minus: string }>> = Object.fromEntries(
  ["battery-3aa", "lipo-1s", "lipo-2s", "lipo-3s"].map((m) => [m, { plus: "PLUS", minus: "GND" }]),
);
/**
 * Línea T, T2c.1: the 5 V regulator takes a battery at VIN, as a motor does, and feeds from VOUT the
 * loads of 5 V that have a supply of their own.
 */
export const REGULATOR = "buck-5v";
export const REGULATOR_OUT = "VOUT";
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
};

/** Models that are not catalogue parts, and their pins. */
export const OWN_PINS: Readonly<Record<string, { readonly required: readonly string[]; readonly allowed?: readonly string[] }>> = {
  resistor: { required: ["1", "2"] },
  "jumper-pin": { required: ["TIP"] },
  "lcd-16x2": { required: ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "K"] },
  "lcd-16x2-i2c": { required: ["GND", "VCC", "SDA", "SCL"] },
  "protoboard-830": { required: [] },
  "protoboard-400": { required: [] },
};

/** The legs a part's model must have: its signals and the netlist's supply pins it really has. */
export function legsOf(module: string, signals: readonly string[]): { required: string[]; allowed: string[] } {
  const no = new Set(NO_LEG[module] ?? []);
  return { required: [...signals, ...supplyPins(module)].filter((p) => !no.has(p)), allowed: [...(EXTRA_LEGS[module] ?? [])] };
}
