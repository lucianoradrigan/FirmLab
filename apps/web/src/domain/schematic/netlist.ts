import type { ProjectState } from "../integration";
import { type Catalog, mcuPinOf } from "../project-wiring";

// Etapa 20.5: the project's electrical netlist. Every board and part is a component; every pin a
// node of a net. FirmLab adds what the wiring implies and a real circuit needs: a series resistor
// for each LED, the I²C pull-ups (on the board when its kit says so, otherwise on the bus), the
// fixed resistor of a light divider, and the supply and ground of each part. Pure and deterministic:
// the same project gives the same netlist, byte for byte (the KiCad export depends on it).

export type NetBus = "i2c" | "spi" | "uart" | "gpio" | "adc" | "pwm" | "power" | "gnd";
export type SymbolKind = "board" | "ic" | "led" | "resistor" | "button" | "pot" | "relay" | "servo" | "ldr";
export type PinType = "power_in" | "power_out" | "bidirectional" | "input" | "output" | "passive";

export interface NetPin {
  /** The pin's number in KiCad (and its name on the symbol). */
  readonly num: string;
  readonly name: string;
  readonly net: string;
  readonly type: PinType;
}
export interface Component {
  readonly ref: string;
  readonly value: string;
  readonly symbol: SymbolKind;
  /** The project's board or part it stands for; resistors FirmLab added name their reason. */
  readonly board?: string;
  readonly part?: string;
  readonly note?: string;
  readonly pins: readonly NetPin[];
}
export interface Net {
  readonly name: string;
  readonly bus: NetBus;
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
const BUS_PULLUP = 4700;

const PREFIX: Readonly<Record<string, string>> = {
  led: "D",
  "led-rgb": "D",
  button: "SW",
  potentiometer: "RV",
  ldr: "R",
  relay: "K",
  servo: "M",
  "microsd-spi": "J",
};
const SYMBOL: Readonly<Record<string, SymbolKind>> = { led: "led", button: "button", potentiometer: "pot", ldr: "ldr", relay: "relay", servo: "servo" };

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

const FUNCTION: Readonly<Record<string, string>> = {
  "i2c-sda": "SDA",
  "i2c-scl": "SCL",
  "spi-mosi": "MOSI",
  "spi-miso": "MISO",
  "spi-sck": "SCK",
  "uart-tx": "TX",
  "uart-rx": "RX",
};

const ohms = (r: number) => (r >= 1000 ? `${String(r / 1000).replace(".", ",")}k` : String(r));
const clean = (s: string) => s.replace(/[^A-Za-z0-9_+-]/g, "_");

/** The kit's note on a pin says how strong its pull-up is ("5.2 kΩ pull-ups"): ohms, if any. */
export function pullupFromNote(note: string | undefined): number | null {
  const m = /([\d.,]+)\s*k\s*Ω?\s*pull-?ups?/i.exec(note ?? "");
  return m?.[1] ? Math.round(Number(m[1].replace(",", ".")) * 1000) : null;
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

  const pinNet = (board: string, pin: string) => `${boardRef.get(board) ?? board}_${clean(pin)}`;
  const gnd = (board: string) => `${boardRef.get(board) ?? board}_GND`;
  const vcc = (board: string) => `${boardRef.get(board) ?? board}_+3V3`;
  const busOf = new Map<string, NetBus>();
  const used = new Map<string, Map<string, PinType>>();
  // A net's readable name: the bus function when it has one (A1_SDA), else the MCU pin (A1_GPIO4).
  const alias = new Map<string, string>();
  const claim = (board: string, pin: string, type: PinType, bus: NetBus, fn?: string) => {
    const id = pinNet(board, pin);
    if (fn && !alias.has(id)) alias.set(id, `${boardRef.get(board) ?? board}_${fn}`);
    const pins = used.get(board) ?? new Map<string, PinType>();
    if (!pins.has(pin) || type === "bidirectional") pins.set(pin, type);
    used.set(board, pins);
    const net = pinNet(board, pin);
    if (!busOf.has(net) || busOf.get(net) === "gpio") busOf.set(net, bus);
  };

  for (const l of p.links)
    for (const w of l.wires ?? []) {
      claim(l.from, w.from, "bidirectional", l.bus === "i2c" ? "i2c" : l.bus === "spi" ? "spi" : l.bus === "uart" ? "uart" : "gpio");
      claim(l.to, w.to, "bidirectional", l.bus === "i2c" ? "i2c" : l.bus === "spi" ? "spi" : l.bus === "uart" ? "uart" : "gpio");
      join(pinNet(l.from, w.from), pinNet(l.to, w.to));
    }
  // Boards wired together share their ground, or no signal between them has a reference.
  for (const l of p.links) if (l.wires?.length) join(gnd(l.from), gnd(l.to));

  const partComps: Component[] = [];
  const extra: Component[] = [];
  const i2cBoards = new Map<string, { sda?: string; scl?: string }>();
  for (const board of p.boards) {
    for (const part of (p.parts ?? []).filter((x) => x.board === board)) {
      const mod = cat.module(part.module);
      if (!mod) continue;
      const r = ref(PREFIX[part.module] ?? "U");
      const pins: NetPin[] = [];
      const logic = cat.board(board)?.logicVolts;
      // Etapa 23.4: an output above the board's logic (an HC-SR04's 5 V echo) reaches the pin through
      // a divider, drawn always: chosen in the project, or suggested by FirmLab when it is not.
      const highOut = mod.drives !== undefined && logic !== undefined && mod.drives > logic;
      for (const s of mod.signals) {
        const pin = part.pins[s.name];
        const bus = BUS_OF_NEED[s.needs] ?? "gpio";
        if (!pin) {
          pins.push({ num: s.name, name: s.name, net: `${r}_${clean(s.name)}_NC`, type: "passive" });
          continue;
        }
        const out = s.needs === "gpio-out" || s.needs === "pwm";
        const fn = FUNCTION[s.needs];
        claim(board, pin, s.needs.startsWith("i2c") ? "bidirectional" : out ? "output" : "input", bus, fn);
        const net = pinNet(board, pin);
        if (s.needs === "i2c-sda") i2cBoards.set(board, { ...i2cBoards.get(board), sda: pin });
        if (s.needs === "i2c-scl") i2cBoards.set(board, { ...i2cBoards.get(board), scl: pin });
        if (part.module === "led" || part.module === "led-rgb") {
          // The pin drives the LED through its resistor: 330 Ω gives ~4 mA from 3.3 V with a red LED.
          const rr = ref("R");
          const mid = `${r}_${clean(s.name)}`;
          busOf.set(mid, "gpio");
          extra.push({
            ref: rr,
            value: "330",
            symbol: "resistor",
            board,
            note: `led:${part.id}`,
            pins: [
              { num: "1", name: "1", net, type: "passive" },
              { num: "2", name: "2", net: mid, type: "passive" },
            ],
          });
          pins.push({ num: s.name, name: s.name, net: mid, type: "passive" });
        } else if (highOut && s.needs === "gpio-in") {
          // 1 kΩ from the part, 2 kΩ to ground: 5 V × 2/3 ≈ 3.3 V at the pin.
          const mid = `${r}_${clean(s.name)}`;
          busOf.set(mid, "gpio");
          const why = part.options?.divider ? "divider-out" : "divider-suggested";
          extra.push(
            { ref: ref("R"), value: "1k", symbol: "resistor", board, note: `${why}:${part.id}`, pins: [{ num: "1", name: "1", net: mid, type: "passive" }, { num: "2", name: "2", net, type: "passive" }] },
            { ref: ref("R"), value: "2k", symbol: "resistor", board, note: `${why}:${part.id}`, pins: [{ num: "1", name: "1", net, type: "passive" }, { num: "2", name: "2", net: gnd(board), type: "passive" }] },
          );
          pins.push({ num: s.name, name: s.name, net: mid, type: "output" });
          if (!part.options?.divider) notes.push(`divider-suggested:${part.id}`);
        } else {
          pins.push({ num: s.name, name: s.name, net, type: s.needs.startsWith("i2c") ? "bidirectional" : out ? "input" : "output" });
        }
        if (part.module === "ldr") {
          // The light divider: the LDR to 3.3 V, a fixed 10 kΩ to ground, the middle to the ADC.
          extra.push({
            ref: ref("R"),
            value: "10k",
            symbol: "resistor",
            board,
            note: `divider:${part.id}`,
            pins: [
              { num: "1", name: "1", net, type: "passive" },
              { num: "2", name: "2", net: gnd(board), type: "passive" },
            ],
          });
        }
      }
      // Supply and ground: every part takes them from its board (an LED and a button only ground).
      if (part.module === "led" || part.module === "led-rgb") pins.push({ num: "K", name: "K", net: gnd(board), type: "passive" });
      else if (part.module === "button") pins.push({ num: "2", name: "2", net: gnd(board), type: "passive" });
      else if (part.module === "potentiometer") {
        pins.push({ num: "1", name: "1", net: vcc(board), type: "passive" }, { num: "3", name: "3", net: gnd(board), type: "passive" });
      } else if (part.module === "ldr") pins.push({ num: "1", name: "1", net: vcc(board), type: "passive" });
      else {
        // Etapa 23.4: a load with its own supply (servo, motor, strip) draws from an external 5 V that
        // shares the ground; a 5 V part (HC-SR04, relay module) from the board's 5 V pin.
        const own = mod.load?.supply === "separate" && (part.options?.power ?? "separate") === "separate";
        const five = mod.supply !== undefined && logic !== undefined && mod.supply.min > logic;
        const supply = own ? `${r}_EXT_5V` : five ? `${boardRef.get(board) ?? board}_+5V` : vcc(board);
        if (supply !== vcc(board)) busOf.set(supply, "power");
        pins.push({ num: "VCC", name: "VCC", net: supply, type: "passive" }, { num: "GND", name: "GND", net: gnd(board), type: "passive" });
      }
      const addr = part.address !== undefined ? ` @0x${part.address.toString(16).toUpperCase()}` : "";
      // A chip goes by its name (BME688), the rest by what it is in the reader's language (LED).
      const label = /\d/.test(part.module) ? part.module.toUpperCase() : input.partName(part.module);
      partComps.push({ ref: r, value: `${label}${addr}`, symbol: SYMBOL[part.module] ?? "ic", board, part: part.id, pins });
    }
    const bus = i2cBoards.get(board);
    if (bus?.sda && bus.scl) {
      const onBoard = BOARD_PULLUPS[board] ?? pullupFromNote(input.pinNote?.(board, bus.sda) ?? input.pinNote?.(board, bus.scl));
      if (onBoard) notes.push(`pullups-board:${board}:${onBoard}`);
      for (const pin of [bus.sda, bus.scl]) {
        extra.push({
          ref: ref("R"),
          value: ohms(onBoard ?? BUS_PULLUP),
          symbol: "resistor",
          board,
          note: onBoard ? "pullup-board" : "pullup",
          pins: [
            { num: "1", name: "1", net: vcc(board), type: "passive" },
            { num: "2", name: "2", net: pinNet(board, pin), type: "passive" },
          ],
        });
      }
    }
  }
  // Each board: the pins in use, its supply and ground.
  for (const board of p.boards) {
    const r = boardRef.get(board) ?? board;
    const pins: NetPin[] = [...(used.get(board) ?? new Map<string, PinType>())]
      .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
      .map(([pin, type]) => ({ num: mcuPinOf(pin), name: mcuPinOf(pin), net: pinNet(board, pin), type: type === "output" ? "output" : type === "input" ? "input" : "bidirectional" }));
    pins.push({ num: "3V3", name: "3V3", net: vcc(board), type: "passive" }, { num: "GND", name: "GND", net: gnd(board), type: "passive" });
    comps.push({ ref: r, value: input.boardName(board), symbol: "board", board, pins });
  }
  comps.push(...partComps, ...extra);

  // Nets: the union's representative names each one; a net's bus is the most specific of its pins'.
  const RANK: Readonly<Record<NetBus, number>> = { gnd: 7, power: 6, i2c: 5, spi: 4, uart: 3, pwm: 2, adc: 1, gpio: 0 };
  const nets = new Map<string, { bus: NetBus; nodes: { ref: string; pin: string }[] }>();
  const pinNets = new Map<string, string>();
  for (const c of comps)
    for (const pin of c.pins) {
      const root = find(pin.net);
      const bus: NetBus = pin.net.endsWith("_GND") ? "gnd" : pin.net.endsWith("_+3V3") ? "power" : (busOf.get(pin.net) ?? "gpio");
      const n = nets.get(root) ?? { bus, nodes: [] };
      if (RANK[bus] > RANK[n.bus]) n.bus = bus;
      n.nodes.push({ ref: c.ref, pin: pin.num });
      nets.set(root, n);
    }
  const order = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
  // The final names: an alias of any member (the smallest, to stay deterministic), else the
  // board pin's id; a name two nets would share keeps the id.
  const pretty = new Map<string, string>();
  const taken = new Set<string>();
  for (const root of [...nets.keys()].sort(order)) {
    const members = [...alias.entries()].filter(([id]) => find(id) === root).map(([, a]) => a).sort(order);
    const want = members[0] ?? root.replace(/_(\d+)$/, "_GPIO$1");
    const name = taken.has(want) ? root : want;
    taken.add(name);
    pretty.set(root, name);
  }
  const final_ = (net: string) => pretty.get(find(net)) ?? find(net);
  for (const board of p.boards) for (const [pin] of used.get(board) ?? []) pinNets.set(`${board}|${pin}`, final_(pinNet(board, pin)));
  const out: Net[] = [...nets]
    .map(([root, n]) => ({ name: final_(root), bus: n.bus, nodes: n.nodes.sort((x, y) => order(x.ref, y.ref) || order(x.pin, y.pin)) }))
    .sort((a, b) => order(a.name, b.name));
  // A component's pins point at their net's final name.
  const final = comps
    .map((c) => ({ ...c, pins: c.pins.map((pin) => ({ ...pin, net: final_(pin.net) })) }))
    .sort((a, b) => order(a.ref.replace(/\d+$/, ""), b.ref.replace(/\d+$/, "")) || order(a.ref, b.ref));
  return { components: final, nets: out, pinNets, notes };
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
    lines.push(`    (comp (ref ${q(c.ref)})`, `      (value ${q(c.value)})`, '      (footprint "")', `      (libsource (lib "firmlab") (part ${q(c.symbol)}) (description ${q(c.note ?? c.symbol)})))`);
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
