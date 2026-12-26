import type { CircuitChip, CircuitPack, CircuitPart, TwoTerminal } from "@firmlab/pack-schema/circuit";
import type { ModulePack } from "@firmlab/pack-schema/module";
import type { Component, Net, NetBus, Netlist, NetPin, SymbolKind } from "../schematic/netlist";
import type { CircuitGroup } from "../schematic/layout";

// Línea P, P4: a circuit pack (packs/circuits/<id>.json, or one that the page builds) as the netlist
// every view draws: the same symbols, KiCad file and parts list as a project's.

export type Lang = "en" | "es";
/** A chip by its id: of parts.json, or `module:<id>`, a catalogue part's bare chip. */
export type ChipOf = (id: string) => CircuitChip | undefined;

const TWO: Readonly<Record<TwoTerminal, { readonly symbol: SymbolKind; readonly library: string; readonly footprint: string }>> = {
  R: { symbol: "resistor", library: "Device:R", footprint: "Resistor_SMD:R_0603_1608Metric" },
  C: { symbol: "capacitor", library: "Device:C", footprint: "Capacitor_SMD:C_0603_1608Metric" },
  L: { symbol: "inductor", library: "Device:L", footprint: "Inductor_SMD:L_Coilcraft_XAL4020-XXX" },
  D: { symbol: "diode", library: "Device:D_Schottky", footprint: "Diode_SMD:D_SOD-123" },
  TVS: { symbol: "tvs", library: "Device:D_TVS", footprint: "Diode_SMD:D_SOD-323" },
  LED: { symbol: "led", library: "Device:LED", footprint: "LED_SMD:LED_0603_1608Metric" },
  BT: { symbol: "cell", library: "Device:Battery_Cell", footprint: "Battery:BatteryHolder_Keystone_1042_1x18650" },
  F: { symbol: "fuse", library: "Device:Fuse", footprint: "Fuse:Fuse_1206_3216Metric" },
  TH: { symbol: "thermistor", library: "Device:Thermistor_NTC", footprint: "Resistor_SMD:R_0603_1608Metric" },
  SW: { symbol: "button", library: "Switch:SW_Push", footprint: "Button_Switch_SMD:SW_Push_1P1T_XKB_TS-1187A" },
  COIL: { symbol: "coil", library: "Device:L", footprint: "Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical" },
};

/** A big ceramic capacitor does not come in 0603 at these voltages. */
const footprintOf = (p: Extract<CircuitPart, { kind: string }>): string => {
  if (p.footprint) return p.footprint;
  const big = p.kind === "C" && /^(\d+(?:\.\d+)?)\s*[uµ]/.exec(p.value);
  return big && Number(big[1]) >= 10 ? "Capacitor_SMD:C_0805_2012Metric" : TWO[p.kind].footprint;
};

/** A catalogue part's chip (`forms.chip`, P1), its supplies on top and its ground below. */
export function moduleChip(m: ModulePack | undefined): CircuitChip | undefined {
  const chip = m?.forms?.chip;
  if (!m || !chip) return undefined;
  const supplies = new Set(chip.supplies.map((s) => s.pin));
  return {
    value: chip.mpn,
    kind: "ic",
    prefix: "U",
    symbol: chip.symbol,
    footprint: chip.footprint,
    datasheet: { title: m.datasheet?.title ?? chip.mpn, url: m.datasheet?.url ?? "https://www.kicad.org" },
    pins: chip.pins.map((p) => ({ num: p.num, name: p.name, type: p.type, ...(supplies.has(p.num) ? { side: "top" as const } : /^(GND|VSS)/.test(p.name) ? { side: "bottom" as const } : {}) })),
  };
}

const BUS: readonly (readonly [RegExp, NetBus])[] = [
  [/^(SDA|SCL)/, "i2c"],
  [/^(MOSI|MISO|SCK|CS)/, "spi"],
  [/^(TX|RX|USB)/, "uart"],
  [/ADC|SENSE|DIV/, "adc"],
];

export interface CircuitDrawing {
  readonly netlist: Netlist;
  readonly groups: readonly CircuitGroup[];
}

export function circuitNetlist(c: CircuitPack, chipOf: ChipOf, lang: Lang): CircuitDrawing {
  const nodes = new Map<string, { ref: string; pin: string }[]>();
  const join = (net: string, ref: string, pin: string) => {
    const list = nodes.get(net) ?? [];
    list.push({ ref, pin });
    nodes.set(net, list);
    return net;
  };
  const components: Component[] = [];
  for (const g of c.groups)
    for (const p of g.parts) {
      if ("kind" in p) {
        const two = TWO[p.kind];
        const pin = (num: string, net: string): NetPin => ({ num, name: num, net: join(net, p.ref, num), type: "passive" });
        components.push({ ref: p.ref, value: p.value, symbol: two.symbol, block: g.id, pins: [pin("1", p.a), pin("2", p.b)], footprint: footprintOf(p), librarySymbol: two.library });
        continue;
      }
      const chip = chipOf(p.chip);
      if (!chip) throw new Error(`${c.id} ${p.ref}: no chip ${p.chip}`);
      for (const key of Object.keys(p.nets)) if (!chip.pins.some((x) => x.num === key || x.name === key)) throw new Error(`${c.id} ${p.ref}: ${p.chip} has no pin ${key}`);
      const pins = chip.pins.map((x): NetPin => {
        const net = p.nets[x.num] ?? p.nets[x.name];
        const fn = x.side === "top" ? "VCC" : x.side === "bottom" ? "GND" : undefined;
        return { num: x.num, name: x.name, type: x.type, net: net ? join(net, p.ref, x.num) : `NC-${p.ref}-${x.num}`, ...(fn ? { fn } : {}) };
      });
      const left = chip.pins.filter((x) => x.side === "left").map((x) => x.num);
      components.push({
        ref: p.ref,
        value: chip.value,
        symbol: chip.kind,
        block: g.id,
        pins,
        footprint: chip.footprint,
        ...(chip.symbol ? { librarySymbol: chip.symbol } : {}),
        numbered: chip.kind === "ic",
        ...(left.length ? { left } : {}),
      });
    }
  const nets = [...nodes].map(([name, list]): Net => {
    const volts = c.rails[name];
    const bus = name === "GND" ? "gnd" : volts !== undefined ? "power" : (BUS.find(([re]) => re.test(name))?.[1] ?? "gpio");
    return { name, bus, nodes: list, ...(volts !== undefined ? { volts } : {}) };
  });
  return {
    netlist: { components, nets, pinNets: new Map(), notes: [] },
    groups: c.groups.map((g) => ({ id: g.id, title: g.title[lang], ...(g.note ? { note: g.note[lang] } : {}), refs: g.parts.map((p) => p.ref) })),
  };
}

export interface BomLine {
  readonly refs: readonly string[];
  readonly value: string;
  readonly footprint: string;
  readonly datasheet?: { readonly title: string; readonly url: string };
}

/** The parts to buy: equal ones on one line, in the order of the circuit. */
export function circuitBom(c: CircuitPack, chipOf: ChipOf): BomLine[] {
  const lines = new Map<string, { refs: string[]; value: string; footprint: string; datasheet?: { title: string; url: string } }>();
  for (const p of c.groups.flatMap((g) => g.parts)) {
    const chip = "kind" in p ? undefined : chipOf(p.chip);
    const value = "kind" in p ? p.value : (chip?.value ?? p.chip);
    const footprint = "kind" in p ? footprintOf(p) : (chip?.footprint ?? "");
    const key = `${p.ref.replace(/\d+$/, "")}|${value}|${footprint}`;
    const line = lines.get(key) ?? { refs: [], value, footprint, ...(chip ? { datasheet: chip.datasheet } : {}) };
    line.refs.push(p.ref);
    lines.set(key, line);
  }
  return [...lines.values()];
}

const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
/** The list as KiCad's own CSV has it: reference, value, footprint, quantity. */
export const bomCsv = (lines: readonly BomLine[]): string =>
  ["Reference,Value,Footprint,Qty,Datasheet", ...lines.map((l) => [l.refs.join(" "), l.value, l.footprint, String(l.refs.length), l.datasheet?.url ?? ""].map(cell).join(","))].join("\n") + "\n";
