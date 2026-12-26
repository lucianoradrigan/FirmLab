import { chipEnd, chipOf, chipRail, omitted } from "../forms";
import type { ProjectState } from "../integration";
import { isFiveVolt, ON_REGULATOR } from "../bench/pins";
import { isBattery, sourceFor } from "../parts/live";
import { addressOf, type Catalog, mcuPinOf, partNames } from "../project-wiring";

// Etapa 20.5, rehecho en la Etapa 26.1: the project's electrical netlist, the one source every view
// draws (diagram, schematic, 3D, code, parts list and checks). Every board and part is a component;
// every pin a node of a net, with its function and voltage. FirmLab adds what the wiring implies and
// a real circuit needs, as real components: a series resistor for each LED (its value worked out
// from the board's logic), the I²C pull-ups (on the board when its kit says so, otherwise on the bus
// unless the student took them out), the divider of an output above the board's logic, a level
// shifter, a button's external pull-up, the fixed resistor of a light divider, and the supply and
// ground of each part. Nets are named as in KiCad: +3V3, +5V and GND; SDA, SCL, MOSI, MISO, SCK, TX
// and RX for a bus; CS_<part> for a chip select; <signal> or <signal>_<part> for the rest; with a
// board prefix (A1_) only when the project has more than one board. Pure and deterministic: the same
// project gives the same netlist, byte for byte (the KiCad exports depend on it).

export type NetBus = "i2c" | "spi" | "uart" | "gpio" | "adc" | "pwm" | "power" | "gnd";
export type SymbolKind = "board" | "ic" | "led" | "resistor" | "button" | "pot" | "relay" | "servo" | "ldr" | "shifter" | "capacitor"
  /** Línea P, P4: what a power or a reset circuit is made of. Pin 1 of each: K, + or either end. */
  | "inductor" | "diode" | "tvs" | "cell" | "fuse" | "thermistor" | "coil" | "nmos" | "pmos";
export type PinType = "power_in" | "power_out" | "bidirectional" | "input" | "output" | "tri_state" | "passive";

export interface NetPin {
  /** The pin's number in KiCad (and its name on the symbol). */
  readonly num: string;
  readonly name: string;
  readonly net: string;
  readonly type: PinType;
  /** Etapa 26.1: what the pin does (SDA, MOSI, CS, GPIO, ADC, PWM, VCC, GND…), for the symbols. */
  readonly fn?: string;
  /** Etapa 26.3: on a board, the header pin it is ("8", "GPIO2", "PB9"), to find its position. */
  readonly board?: string;
}
export interface Component {
  readonly ref: string;
  readonly value: string;
  readonly symbol: SymbolKind;
  /** The project's board or part it stands for; resistors FirmLab added name their reason. */
  readonly board?: string;
  readonly part?: string;
  readonly note?: string;
  /** Etapa 26.1: the block it is drawn in: its part, its board, or `i2c:<board>` for the pull-ups. */
  readonly block: string;
  readonly pins: readonly NetPin[];
  /** Línea P, P1: a chip's KiCad footprint and official symbol, and the footprint of its passives. */
  readonly footprint?: string;
  readonly librarySymbol?: string;
  /** Its pins are a package's: drawn with their numbers. */
  readonly numbered?: boolean;
  /** Línea P, P4: the pins drawn on its left (a module's 40 pads do not fit on one side). */
  readonly left?: readonly string[];
}
export interface Net {
  readonly name: string;
  readonly bus: NetBus;
  /** Etapa 26.1: its voltage: the supply's, or the logic level of the pins on it. */
  readonly volts?: number;
  readonly nodes: readonly { readonly ref: string; readonly pin: string }[];
}
export interface Netlist {
  readonly components: readonly Component[];
  readonly nets: readonly Net[];
  /** Board pin → its net, to colour the simulation: `${board}|${pin}`. */
  readonly pinNets: ReadonlyMap<string, string>;
  readonly notes: readonly string[];
}

/** I²C pull-ups a board already has, from its documentation (ohms). */
const BOARD_PULLUPS: Readonly<Record<string, number>> = {
  // The Pi's GPIO2/GPIO3 have 1.8 kΩ to 3.3 V on the board (Raspberry Pi documentation, "GPIO").
  "raspberry-pi-5": 1800,
  "raspberry-pi-zero-2w": 1800,
};
/** What FirmLab puts on a bus without them: 4.7 kΩ, the usual value at 100–400 kHz and 3.3 V. */
export const BUS_PULLUP = 4700;
/** A button's external pull-up. */
const BUTTON_PULLUP = 10_000;

const PREFIX: Readonly<Record<string, string>> = {
  led: "D",
  "led-rgb": "D",
  button: "SW",
  "limit-switch": "SW",
  "rotary-encoder": "SW",
  potentiometer: "RV",
  ldr: "R",
  relay: "K",
  servo: "M",
  "dc-motor": "U",
  "stepper-28byj48": "M",
  "servo-continuous": "M",
  "battery-3aa": "BT",
  "lipo-1s": "BT",
  "lipo-2s": "BT",
  "lipo-3s": "BT",
  "buck-5v": "U",
  "cell-18650": "BT",
  "usb-c-5v": "J",
  "microsd-spi": "J",
  ssd1306: "DS",
  "lcd-16x2-i2c": "DS",
  "bus-servo": "M",
  st7789: "DS",
  ili9341: "DS",
  max7219: "DS",
  tm1637: "DS",
  rc522: "U",
  mcp3008: "U",
  "ws2812b-strip": "J",
};
/** What a source's output is called in the schematic. */
const RAIL: Readonly<Record<string, string>> = { "usb-c-5v": "USB_5V", bq51013b: "QI_5V", tps61023: "BOOST_5V", ap2112k: "LDO_3V3", tps63020: "REG_3V3" };
const railName = (module: string, battery: boolean): string => RAIL[module] ?? (battery ? "VBAT" : "BEC_5V");
const SYMBOL: Readonly<Record<string, SymbolKind>> = { led: "led", button: "button", potentiometer: "pot", ldr: "ldr", relay: "relay", servo: "servo", "servo-continuous": "servo" };

const BUS_OF_NEED: Readonly<Record<string, NetBus>> = {
  "i2c-sda": "i2c",
  "i2c-scl": "i2c",
  "spi-mosi": "spi",
  "spi-miso": "spi",
  "spi-sck": "spi",
  "spi-cs": "spi",
  "uart-tx": "uart",
  "uart-rx": "uart",
  adc: "adc",
  pwm: "pwm",
};

/** The shared bus lines: their net is named by function. */
const FUNCTION: Readonly<Record<string, string>> = {
  "i2c-sda": "SDA",
  "i2c-scl": "SCL",
  "spi-mosi": "MOSI",
  "spi-miso": "MISO",
  "spi-sck": "SCK",
  "uart-tx": "TX",
  "uart-rx": "RX",
};
/** What a pin does, for the symbol (a part's signal by its need). */
const ROLE: Readonly<Record<string, string>> = {
  ...FUNCTION,
  "spi-cs": "CS",
  "gpio-in": "GPIO",
  "gpio-out": "GPIO",
  adc: "ADC",
  pwm: "PWM",
};

/**
 * Etapa 26.3: who drives each need, seen from the board: the board drives a GPIO output, PWM, SPI's
 * MOSI, SCK and CS and a UART's TX; the part drives the rest. I²C is both ways. A part's MISO is
 * tri-state: several share the line and only the selected one drives it.
 */
const BOARD_DRIVES: ReadonlySet<string> = new Set(["gpio-out", "pwm", "spi-mosi", "spi-sck", "spi-cs", "uart-tx"]);
const boardPinType = (need: string): PinType => (need.startsWith("i2c") ? "bidirectional" : BOARD_DRIVES.has(need) ? "output" : "input");
const partPinType = (need: string): PinType => (need.startsWith("i2c") ? "bidirectional" : need === "spi-miso" ? "tri_state" : BOARD_DRIVES.has(need) ? "input" : "output");

const ohms = (r: number) => (r >= 1_000_000 ? `${String(r / 1_000_000).replace(".", ",")}M` : r >= 1000 ? `${String(r / 1000).replace(".", ",")}k` : String(r));
const clean = (s: string) => s.replace(/[^A-Za-z0-9_+-]/g, "_");

/** The kit's note on a pin says how strong its pull-up is ("5.2 kΩ pull-ups"): ohms, if any. */
export function pullupFromNote(note: string | undefined): number | null {
  const m = /([\d.,]+)\s*k\s*Ω?\s*pull-?ups?/i.exec(note ?? "");
  return m?.[1] ? Math.round(Number(m[1].replace(",", ".")) * 1000) : null;
}

/** The I²C pull-ups a board has on itself (ohms), from FirmLab's table or the kit's notes. */
export function boardPullup(board: string, sda: string | undefined, scl: string | undefined, pinNote?: (board: string, pin: string) => string | undefined): number | null {
  return BOARD_PULLUPS[board] ?? pullupFromNote((sda ? pinNote?.(board, sda) : undefined) ?? (scl ? pinNote?.(board, scl) : undefined));
}

/** E12 values, one decade: an LED's resistor is the next one up from what the current needs. */
const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
/**
 * Etapa 26.2: an LED's series resistor, from the board's logic level: a red LED drops about 2 V
 * and 5 mA is bright enough and well within any pin, so (V − 2 V) / 5 mA, up to the next E12
 * value. 3.3 V → 270 Ω; 5 V → 680 Ω.
 */
export function ledResistor(logicVolts: number | undefined, forward = 2, ma = 5): number {
  const want = Math.max(10, (((logicVolts ?? 3.3) - forward) / ma) * 1000);
  for (let decade = 1; decade <= 100_000; decade *= 10) for (const v of E12) if (v * decade >= want - 1e-9) return v * decade;
  return 1_000_000;
}

export interface NetlistInput {
  /** The short name of each board, for the symbols. */
  readonly boardName: (id: string) => string;
  /** A part's name in the reader's language. */
  readonly partName: (module: string) => string;
  /** The pin's note in the board's kit (pins.csv), when there is one. */
  readonly pinNote?: (board: string, pin: string) => string | undefined;
}

export function buildNetlist(p: ProjectState, cat: Catalog, input: NetlistInput): Netlist {
  const comps: Component[] = [];
  const notes: string[] = [];
  const counters = new Map<string, number>();
  const ref = (prefix: string) => {
    const n = (counters.get(prefix) ?? 0) + 1;
    counters.set(prefix, n);
    return `${prefix}${n}`;
  };
  const boardRef = new Map(p.boards.map((b) => [b, ref("A")]));
  const many = p.boards.length > 1;
  const pre = (board: string) => (many ? `${boardRef.get(board) ?? board}_` : "");
  const names = partNames(p.parts ?? []);
  // Union of nets: link wires join a pin of one board with a pin of another.
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== undefined && parent.get(r) !== r) r = parent.get(r) ?? r;
    parent.set(x, r);
    return r;
  };
  const join = (a: string, b: string) => {
    const [x, y] = [find(a), find(b)].sort();
    if (x && y && x !== y) parent.set(y, x);
  };

  // Internal ids: always board-prefixed (unique); the readable names come at the end.
  const pinNet = (board: string, pin: string) => `${boardRef.get(board) ?? board}:${clean(pin)}`;
  const gnd = (board: string) => `${boardRef.get(board) ?? board}:GND`;
  const vcc = (board: string) => `${boardRef.get(board) ?? board}:+3V3`;
  const five = (board: string) => `${boardRef.get(board) ?? board}:+5V`;
  // Etapa 26.3: the parts take the board's logic rail: +5V on a 5 V board (the Uno), else +3V3.
  const logicRail = (board: string) => ((cat.board(board)?.logicVolts ?? 3.3) >= 4.5 ? five(board) : vcc(board));
  const busOf = new Map<string, NetBus>();
  const voltsOf = new Map<string, number>();
  const used = new Map<string, Map<string, { type: PinType; fn?: string }>>();
  // A net's readable name: the bus function when it has one (SDA), a part's signal (TRIG), a chip
  // select (CS_ST7789), else the MCU pin (GPIO4).
  const alias = new Map<string, string>();
  const claim = (board: string, pin: string, type: PinType, bus: NetBus, name?: string, fn?: string) => {
    const id = pinNet(board, pin);
    if (name && !alias.has(id)) alias.set(id, `${pre(board)}${name}`);
    const pins = used.get(board) ?? new Map<string, { type: PinType; fn?: string }>();
    const had = pins.get(pin);
    if (!had || type === "bidirectional") pins.set(pin, { type, fn: fn ?? had?.fn });
    used.set(board, pins);
    if (!busOf.has(id) || busOf.get(id) === "gpio") busOf.set(id, bus);
    const logic = cat.board(board)?.logicVolts;
    if (logic !== undefined) voltsOf.set(id, logic);
  };

  for (const l of p.links) {
    const bus: NetBus = l.bus === "i2c" ? "i2c" : l.bus === "spi" ? "spi" : l.bus === "uart" ? "uart" : "gpio";
    for (const w of l.wires ?? []) {
      claim(l.from, w.from, "bidirectional", bus);
      claim(l.to, w.to, "bidirectional", bus);
      join(pinNet(l.from, w.from), pinNet(l.to, w.to));
    }
  }
  // Boards wired together share their ground, or no signal between them has a reference.
  for (const l of p.links) if (l.wires?.length && l.ground !== false) join(gnd(l.from), gnd(l.to));

  // A signal's net name: unique in the project, or with the part's name after it.
  const signalCount = new Map<string, number>();
  for (const part of p.parts ?? []) for (const s of cat.module(part.module)?.signals ?? []) if (!FUNCTION[s.needs] && s.needs !== "spi-cs") signalCount.set(s.name, (signalCount.get(s.name) ?? 0) + 1);
  const short = (partId: string, module: string) => clean((names.get(partId) ?? module).toUpperCase());

  const partComps: Component[] = [];
  const extra: Component[] = [];
  // Línea T, T2b.3: a board's battery holder. Its + feeds the motors of that board and nothing else;
  // its − is the board's ground. The first one feeds them when there are several.
  const holderNet = (id: string) => `BAT_${clean(id)}:VBAT`;
  const holderOf = (part: { board: string; module: string }) => sourceFor(part, p.parts ?? [], cat.module);
  // T2c.1: a 5 V regulator on that battery feeds the 5 V loads with a supply of their own.
  const regulatorOf = (board: string) => (p.parts ?? []).find((x) => x.board === board && isFiveVolt(x.module));
  const i2cBoards = new Map<string, { sda?: string; scl?: string }>();
  for (const board of p.boards) {
    const logic = cat.board(board)?.logicVolts;
    for (const part of (p.parts ?? []).filter((x) => x.board === board)) {
      const mod = cat.module(part.module);
      if (!mod) continue;
      const r = ref(PREFIX[part.module] ?? "U");
      const pins: NetPin[] = [];
      const own = (s: string) => `${r}:${clean(s)}`;
      // Etapa 23.4: an output above the board's logic (an HC-SR04's 5 V echo) reaches the pin through
      // a divider, drawn always: chosen in the project, or suggested by FirmLab when it is not.
      const highOut = mod.drives !== undefined && logic !== undefined && mod.drives > logic;
      // Etapa 26.1: an input whose high is above the board's logic (WS2812B data at 5 V) gets its level
      // shifter as a real part when the project has one.
      const shifted = part.options?.levelShifter === true && mod.inputHigh !== undefined;
      for (const s of mod.signals) {
        const pin = part.pins[s.name];
        const role = ROLE[s.needs] ?? "GPIO";
        if (!pin) {
          pins.push({ num: s.name, name: s.name, net: `${r}:${clean(s.name)}_NC`, type: "passive", fn: role });
          continue;
        }
        const bus = BUS_OF_NEED[s.needs] ?? "gpio";
        const fname =
          FUNCTION[s.needs] ?? (s.needs === "spi-cs" ? `CS_${short(part.id, part.module)}` : (signalCount.get(s.name) ?? 0) > 1 ? `${clean(s.name)}_${short(part.id, part.module)}` : clean(s.name));
        claim(board, pin, boardPinType(s.needs), bus, fname, role);
        const net = pinNet(board, pin);
        if (s.needs === "i2c-sda") i2cBoards.set(board, { ...i2cBoards.get(board), sda: pin });
        if (s.needs === "i2c-scl") i2cBoards.set(board, { ...i2cBoards.get(board), scl: pin });
        if (part.module === "led" || part.module === "led-rgb") {
          // The pin drives the LED through its resistor, sized for the board's logic (ledResistor).
          const mid = own(s.name);
          busOf.set(mid, "gpio");
          extra.push({
            ref: ref("R"),
            value: ohms(part.options?.resistor ?? ledResistor(logic)),
            symbol: "resistor",
            board,
            note: `led:${part.id}`,
            block: part.id,
            pins: [
              { num: "1", name: "1", net, type: "passive" },
              { num: "2", name: "2", net: mid, type: "passive" },
            ],
          });
          pins.push({ num: s.name, name: s.name, net: mid, type: "passive", fn: "A" });
        } else if (highOut && (s.needs === "gpio-in" || s.needs === "adc")) {
          // 1 kΩ from the part, 2 kΩ to ground: 5 V × 2/3 ≈ 3.3 V at the pin. Línea P, P3: ten times
          // that for an analog output, which feeds little (an ACS712's asks for 4.7 kΩ or more).
          const [top, bottom] = s.needs === "adc" ? ["10k", "20k"] : ["1k", "2k"];
          const mid = own(s.name);
          busOf.set(mid, "gpio");
          if (mod.drives !== undefined) voltsOf.set(mid, mod.drives);
          const why = part.options?.divider ? "divider-out" : "divider-suggested";
          extra.push(
            { ref: ref("R"), value: top, symbol: "resistor", board, note: `${why}:${part.id}`, block: part.id, pins: [{ num: "1", name: "1", net: mid, type: "passive" }, { num: "2", name: "2", net, type: "passive" }] },
            { ref: ref("R"), value: bottom, symbol: "resistor", board, note: `${why}:${part.id}`, block: part.id, pins: [{ num: "1", name: "1", net, type: "passive" }, { num: "2", name: "2", net: gnd(board), type: "passive" }] },
          );
          pins.push({ num: s.name, name: s.name, net: mid, type: "output", fn: role });
          if (!part.options?.divider) notes.push(`divider-suggested:${part.id}`);
        } else if (shifted && s.needs === "gpio-out") {
          // A one-channel level shifter: the pin on its low side, the part on its high side.
          const mid = own(s.name);
          busOf.set(mid, "gpio");
          voltsOf.set(mid, 5);
          extra.push({
            ref: ref("U"),
            value: "Level shifter",
            symbol: "shifter",
            board,
            note: `shifter:${part.id}`,
            block: part.id,
            pins: [
              { num: "1", name: "LV", net: logicRail(board), type: "passive", fn: "VCC" },
              { num: "2", name: "A", net, type: "passive", fn: "GPIO" },
              { num: "3", name: "HV", net: five(board), type: "passive", fn: "VCC" },
              { num: "4", name: "B", net: mid, type: "passive", fn: "GPIO" },
              { num: "5", name: "GND", net: gnd(board), type: "passive", fn: "GND" },
            ],
          });
          busOf.set(five(board), "power");
          pins.push({ num: s.name, name: s.name, net: mid, type: "input", fn: role });
        } else {
          pins.push({ num: s.name, name: s.name, net, type: partPinType(s.needs), fn: role });
        }
        if (part.module === "ldr") {
          // The light divider: the LDR to 3.3 V, a fixed 10 kΩ to ground, the middle to the ADC.
          extra.push({
            ref: ref("R"),
            value: "10k",
            symbol: "resistor",
            board,
            note: `divider:${part.id}`,
            block: part.id,
            pins: [
              { num: "1", name: "1", net, type: "passive" },
              { num: "2", name: "2", net: gnd(board), type: "passive" },
            ],
          });
        }
        if (mod.bus === "onewire") {
          // Línea P, P3: nobody drives the wire high, so its resistor does (4.7 kΩ, DS18B20 sheet).
          extra.push({
            ref: ref("R"),
            value: ohms(BUS_PULLUP),
            symbol: "resistor",
            board,
            note: `pullup-onewire:${part.id}`,
            block: part.id,
            pins: [
              { num: "1", name: "1", net: logicRail(board), type: "passive" },
              { num: "2", name: "2", net, type: "passive" },
            ],
          });
        }
        if (part.module === "button" && part.options?.pullup === "external") {
          extra.push({
            ref: ref("R"),
            value: ohms(BUTTON_PULLUP),
            symbol: "resistor",
            board,
            note: `pullup-button:${part.id}`,
            block: part.id,
            pins: [
              { num: "1", name: "1", net: logicRail(board), type: "passive" },
              { num: "2", name: "2", net, type: "passive" },
            ],
          });
        }
      }
      const chip = chipOf(part, mod);
      const address = addressOf(part, mod);
      // Supply and ground: every part takes them from its board (an LED and a button only ground).
      if (chip) {
        // Línea P, P1: the package's pins, by number, and around them what the data sheet asks for.
        const signals = new Map(pins.map((x) => [x.name, x]));
        pins.length = 0;
        const rail = chipRail(chip, logic ?? 3.3) === (logic ?? 3.3) ? logicRail(board) : vcc(board);
        const reg = chip.needs.find((n) => n.kind === "regulator");
        const regulator = reg?.kind === "regulator" && !omitted(part, reg.id) ? reg : undefined;
        const core = regulator ? own(`+${String(regulator.volts).replace(".", "V")}`) : rail;
        if (regulator) {
          busOf.set(core, "power");
          voltsOf.set(core, regulator.volts);
          alias.set(core, `${pre(board)}+${String(regulator.volts).replace(".", "V")}`);
        }
        const add = (kind: "R" | "C", value: string, a: string, z: string, note: string) =>
          extra.push({
            ref: ref(kind),
            value,
            symbol: kind === "R" ? "resistor" : "capacitor",
            board,
            note: `${note}:${part.id}`,
            block: part.id,
            footprint: kind === "R" ? "Resistor_SMD:R_0603_1608Metric" : "Capacitor_SMD:C_0603_1608Metric",
            pins: [
              { num: "1", name: "1", net: a, type: "passive" },
              { num: "2", name: "2", net: z, type: "passive" },
            ],
          });
        const netAt = new Map<string, string>();
        for (const cp of chip.pins) {
          const end = chipEnd(chip, part, cp.num, address);
          const sig = end.to === "signal" ? signals.get(end.signal) : undefined;
          const net = sig?.net ?? (end.to === "supply" ? core : end.to === "io" ? rail : end.to === "gnd" ? gnd(board) : own(end.to === "own" ? cp.name : `${cp.num}_${cp.name}_NC`));
          netAt.set(cp.num, net);
          // The rails go above and below the box; a pin tied to one stays with the signals.
          const fn = cp.net === "supply" || cp.net === "io" ? "VCC" : cp.net === "gnd" ? "GND" : cp.signal ? sig?.fn : "GPIO";
          pins.push({ num: cp.num, name: cp.name, net, type: cp.type, ...(fn ? { fn } : {}) });
        }
        if (regulator) {
          extra.push({
            ref: ref("U"),
            value: regulator.mpn,
            symbol: "ic",
            board,
            note: `chip-regulator:${part.id}`,
            block: part.id,
            footprint: regulator.footprint,
            librarySymbol: `Regulator_Linear:${regulator.mpn}`,
            numbered: true,
            pins: [
              { num: "1", name: "VIN", net: rail, type: "power_in", fn: "VCC" },
              { num: "3", name: "EN", net: rail, type: "input", fn: "VCC" },
              { num: "5", name: "VOUT", net: core, type: "passive", fn: "VCC" },
              { num: "2", name: "GND", net: gnd(board), type: "power_in", fn: "GND" },
              { num: "4", name: "NC", net: own("REG_NC"), type: "passive", fn: "GPIO" },
            ],
          });
          add("C", regulator.capacitor, rail, gnd(board), "chip-regulator-cap");
          add("C", regulator.capacitor, core, gnd(board), "chip-regulator-cap");
        }
        for (const n of chip.needs) {
          if (!("pin" in n) || omitted(part, n.id)) continue;
          const at = netAt.get(n.pin);
          if (at === undefined) continue;
          if (n.kind === "decoupling") add("C", n.value, at, gnd(board), "chip-decoupling");
          else if (n.kind === "capacitor") add("C", n.value, at, gnd(board), "chip-capacitor");
          else if (n.kind === "pullup") add("R", ohms(n.ohms), rail, at, "chip-pullup");
        }
      } else if (mod.source) {
        const plus = holderNet(part.id);
        busOf.set(plus, "power");
        voltsOf.set(plus, mod.source.volts);
        const battery = isBattery(mod);
        const same = (p.parts ?? []).filter((x) => cat.module(x.module)?.source !== undefined && isBattery(cat.module(x.module)) === battery).length > 1;
        if (!battery && mod.load?.motor) {
          const from = holderOf(part);
          pins.push({ num: mod.load.motor.pin, name: mod.load.motor.pin, net: from ? holderNet(from.id) : own("EXT_IN"), type: "passive", fn: "VCC" });
          if (!from) busOf.set(own("EXT_IN"), "power");
        }
        alias.set(plus, `${pre(board)}${railName(mod.id, battery)}${same ? `_${short(part.id, part.module)}` : ""}`);
        pins.push({ num: mod.source.plus, name: mod.source.plus, net: plus, type: "passive", fn: "VCC" }, { num: mod.source.minus, name: mod.source.minus, net: gnd(board), type: "passive", fn: "GND" });
      } else if (part.module === "led-rgb" && part.options?.common === "anode") pins.push({ num: "K", name: "A", net: logicRail(board), type: "passive", fn: "VCC" });
      else if (part.module === "led" || part.module === "led-rgb") pins.push({ num: "K", name: "K", net: gnd(board), type: "passive", fn: "GND" });
      else if (part.module === "button") pins.push({ num: "2", name: "2", net: gnd(board), type: "passive", fn: "GND" });
      else if (part.module === "limit-switch") pins.push({ num: "COM", name: "COM", net: gnd(board), type: "passive", fn: "GND" });
      else if (part.module === "potentiometer") {
        pins.push({ num: "1", name: "1", net: logicRail(board), type: "passive", fn: "VCC" }, { num: "3", name: "3", net: gnd(board), type: "passive", fn: "GND" });
      } else if (part.module === "ldr") pins.push({ num: "1", name: "1", net: logicRail(board), type: "passive", fn: "VCC" });
      else {
        // Etapa 23.4: a load with its own supply (servo, motor, strip) draws from an external 5 V that
        // shares the ground; a 5 V part (HC-SR04, relay module) from the board's 5 V pin.
        const ownSupply = mod.load?.supply === "separate" && (part.options?.power ?? "separate") === "separate";
        const needsFive = mod.supply !== undefined && logic !== undefined && mod.supply.min > logic;
        const drives = mod.load?.motor?.logic;
        const regulator = ownSupply && ON_REGULATOR.has(part.module) ? regulatorOf(board) : undefined;
        const holder = regulator ?? (mod.load?.motor && ownSupply ? holderOf(part) : undefined);
        // A driver with a leg of its own for the motor (TB6612FNG): its logic stays on the board.
        const motorLeg = holder && mod.load?.motor && mod.load.motor.pin !== "VCC" ? mod.load.motor.pin : undefined;
        // Línea P, P2: a driver whose motor leg always shows, with a battery in the project or without one.
        if (drives && mod.load?.motor && !holder) {
          pins.push({ num: mod.load.motor.pin, name: mod.load.motor.pin, net: own(`EXT_${mod.load.motor.pin}`), type: "passive", fn: "VCC" });
          busOf.set(own(`EXT_${mod.load.motor.pin}`), "power");
        }
        if (motorLeg && holder) pins.push({ num: motorLeg, name: motorLeg, net: holderNet(holder.id), type: "passive", fn: "VCC" });
        const supply = holder ? (motorLeg ? logicRail(board) : holderNet(holder.id)) : ownSupply && !drives ? `${r}:EXT_5V` : needsFive ? five(board) : logicRail(board);
        if (supply !== logicRail(board)) busOf.set(supply, "power");
        if (supply !== logicRail(board) && !holder) voltsOf.set(supply, 5);
        if (drives !== "none") pins.push({ num: "VCC", name: "VCC", net: supply, type: "passive", fn: "VCC" });
        pins.push({ num: "GND", name: "GND", net: gnd(board), type: "passive", fn: "GND" });
      }
      // Etapa 26.3: the address it answers on, its usual one included.
      const addr = address !== undefined ? ` @0x${address.toString(16).toUpperCase()}` : "";
      // A chip goes by its name (BME688), the rest by what it is in the reader's language (LED).
      const label = chip ? chip.mpn : /\d/.test(part.module) ? part.module.toUpperCase() : input.partName(part.module);
      partComps.push({ ref: r, value: `${label}${addr}`, symbol: SYMBOL[part.module] ?? "ic", board, part: part.id, block: part.id, ...(chip ? { footprint: chip.footprint, numbered: true, ...(chip.symbol ? { librarySymbol: chip.symbol } : {}) } : {}), pins });
    }
    const bus = i2cBoards.get(board);
    if (bus?.sda && bus.scl) {
      const onBoard = boardPullup(board, bus.sda, bus.scl, input.pinNote);
      if (onBoard) notes.push(`pullups-board:${board}:${onBoard}`);
      // Etapa 26.2: without pull-ups on the board, FirmLab adds them unless the student took them out.
      const wanted = onBoard !== null || p.pullups?.[board] !== false;
      if (!wanted) notes.push(`pullups-none:${board}`);
      if (wanted)
        for (const pin of [bus.sda, bus.scl]) {
          extra.push({
            ref: ref("R"),
            value: ohms(onBoard ?? BUS_PULLUP),
            symbol: "resistor",
            board,
            note: onBoard ? "pullup-board" : "pullup",
            block: `i2c:${board}`,
            pins: [
              { num: "1", name: "1", net: logicRail(board), type: "passive" },
              { num: "2", name: "2", net: pinNet(board, pin), type: "passive" },
            ],
          });
        }
    }
  }
  // Each board: the pins in use, its supply and ground.
  for (const board of p.boards) {
    const r = boardRef.get(board) ?? board;
    const pins: NetPin[] = [...(used.get(board) ?? new Map<string, { type: PinType; fn?: string }>())]
      .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
      .map(([pin, u]): NetPin => ({
        num: mcuPinOf(pin),
        name: mcuPinOf(pin),
        net: pinNet(board, pin),
        type: u.type === "output" || u.type === "input" ? u.type : "bidirectional",
        fn: u.fn ?? "GPIO",
        board: pin,
      }));
    // Its logic rail always; the other one when a part takes it.
    const takes = (net: string) => [...comps, ...partComps, ...extra].some((c) => c.pins.some((x) => x.net === net));
    if (logicRail(board) === vcc(board) || takes(vcc(board))) pins.push({ num: "3V3", name: "3V3", net: vcc(board), type: "passive", fn: "VCC" });
    if (logicRail(board) === five(board) || takes(five(board))) pins.push({ num: "5V", name: "5V", net: five(board), type: "passive", fn: "VCC" });
    pins.push({ num: "GND", name: "GND", net: gnd(board), type: "passive", fn: "GND" });
    comps.push({ ref: r, value: input.boardName(board), symbol: "board", board, block: board, pins });
    voltsOf.set(vcc(board), 3.3);
    voltsOf.set(five(board), 5);
    voltsOf.set(gnd(board), 0);
  }
  comps.push(...partComps, ...extra);

  // Nets: the union's representative names each one; a net's bus is the most specific of its pins'.
  const RANK: Readonly<Record<NetBus, number>> = { gnd: 7, power: 6, i2c: 5, spi: 4, uart: 3, pwm: 2, adc: 1, gpio: 0 };
  const nets = new Map<string, { bus: NetBus; volts?: number; nodes: { ref: string; pin: string }[] }>();
  const pinNets = new Map<string, string>();
  const isGnd = (id: string) => id.endsWith(":GND");
  const isVcc = (id: string) => id.endsWith(":+3V3") || id.endsWith(":+5V");
  for (const c of comps)
    for (const pin of c.pins) {
      const root = find(pin.net);
      const bus: NetBus = isGnd(pin.net) ? "gnd" : isVcc(pin.net) ? "power" : (busOf.get(pin.net) ?? "gpio");
      const n = nets.get(root) ?? { bus, nodes: [] };
      if (RANK[bus] > RANK[n.bus]) n.bus = bus;
      const v = voltsOf.get(pin.net);
      if (v !== undefined && n.volts === undefined) n.volts = v;
      n.nodes.push({ ref: c.ref, pin: pin.num });
      nets.set(root, n);
    }
  const order = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
  // The final names: an alias of any member (the smallest, to stay deterministic), else a readable
  // form of the id (A1:GND → GND, A1:4 → GPIO4); a name two nets would share keeps a longer form.
  const readable = (root: string) => {
    const [b = "", rest = ""] = root.split(":");
    const p0 = many ? `${b}_` : "";
    if (rest === "GND" || rest === "+3V3" || rest === "+5V") {
      // One ground for linked boards: GND when every board's ground is on it.
      if (rest === "GND" && many && p.boards.every((bd) => find(gnd(bd)) === root)) return "GND";
      return `${p0}${rest}`;
    }
    if (/^\d+$/.test(rest)) return `${p0}GPIO${rest}`;
    return `${b.startsWith("A") ? p0 : `${b}_`}${rest}`;
  };
  const pretty = new Map<string, string>();
  const taken = new Set<string>();
  for (const root of [...nets.keys()].sort(order)) {
    const members = [...alias.entries()].filter(([id]) => find(id) === root).map(([, a]) => a).sort(order);
    const want = members[0] ?? readable(root);
    const name = taken.has(want) ? readable(root).replace(/:/g, "_") : want;
    taken.add(name);
    pretty.set(root, name);
  }
  const final_ = (net: string) => pretty.get(find(net)) ?? find(net).replace(/:/g, "_");
  for (const board of p.boards) for (const [pin] of used.get(board) ?? []) pinNets.set(`${board}|${pin}`, final_(pinNet(board, pin)));
  const out: Net[] = [...nets]
    .map(([root, n]) => ({ name: final_(root), bus: n.bus, ...(n.volts !== undefined ? { volts: n.volts } : {}), nodes: n.nodes.sort((x, y) => order(x.ref, y.ref) || order(x.pin, y.pin)) }))
    .sort((a, b) => order(a.name, b.name));
  // A component's pins point at their net's final name.
  const final = comps
    .map((c) => ({ ...c, pins: c.pins.map((pin) => ({ ...pin, net: final_(pin.net) })) }))
    .sort((a, b) => order(a.ref.replace(/\d+$/, ""), b.ref.replace(/\d+$/, "")) || order(a.ref, b.ref));
  return { components: final, nets: out, pinNets, notes };
}

/** Etapa 26.1: the bill of materials: one line per kind of component, with its references. */
export interface BomLine {
  readonly refs: readonly string[];
  readonly value: string;
  readonly symbol: SymbolKind;
  readonly part?: string;
  /** Why FirmLab added it (an LED's resistor, the pull-ups…), for the components it added. */
  readonly note?: string;
}
export function bomOf(n: Netlist): BomLine[] {
  const lines = new Map<string, { refs: string[]; value: string; symbol: SymbolKind; part?: string; note?: string }>();
  for (const c of n.components) {
    const key = c.part ? `part:${c.part}` : `${c.symbol}|${c.value}|${c.note?.split(":")[0] ?? ""}`;
    const line = lines.get(key) ?? { refs: [], value: c.value, symbol: c.symbol, ...(c.part ? { part: c.part } : {}), ...(c.note ? { note: c.note.split(":")[0] } : {}) };
    line.refs.push(c.ref);
    lines.set(key, line);
  }
  return [...lines.values()];
}

/** The netlist in KiCad's format (.net, s-expression "E"), to open it in Pcbnew. */
export function kicadNetlist(n: Netlist, project: string): string {
  const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  const lines = [
    '(export (version "E")',
    "  (design",
    `    (source ${q(`${project}.kicad_sch`)})`,
    '    (tool "FirmLab"))',
    "  (components",
  ];
  for (const c of n.components) {
    lines.push(`    (comp (ref ${q(c.ref)})`, `      (value ${q(c.value)})`, `      (footprint ${q(c.footprint ?? "")})`, `      (libsource (lib "firmlab") (part ${q(c.symbol)}) (description ${q(c.note ?? c.symbol)})))`);
  }
  lines.push("  )", "  (nets");
  n.nets.forEach((net, i) => {
    lines.push(`    (net (code ${q(String(i + 1))}) (name ${q(`/${net.name}`)})`);
    for (const node of net.nodes) {
      const type = n.components.find((c) => c.ref === node.ref)?.pins.find((p) => p.num === node.pin)?.type ?? "passive";
      lines.push(`      (node (ref ${q(node.ref)}) (pin ${q(node.pin)}) (pintype ${q(type)}))`);
    }
    lines.push("    )");
  });
  lines.push("  )", ")", "");
  return lines.join("\n");
}
