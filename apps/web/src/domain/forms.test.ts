import { describe, expect, it } from "vitest";
import { catalog, MODULES } from "@/platform/module-registry";
import { connectPart } from "./connections/autowire";
import { fixOf } from "./connections/fixes";
import { farads } from "./forms";
import type { Part, ProjectState } from "./integration";
import { checkWiring, pinMapCode } from "./project-wiring";
import { buildNetlist, type Netlist } from "./schematic/netlist";

const CHIPS = [...MODULES.values()].filter((m) => m.forms).map((m) => m.id);
const ESP = "esp32-s3-devkitc1";
const UNO = "arduino-uno-r3";

function project(module: string, options: Part["options"], board = ESP, address?: number): ProjectState {
  const empty: ProjectState = { boards: [board], links: [], increments: [], parts: [] };
  const part: Part = { id: "p1", module, board, pins: {}, ...(options ? { options } : {}), ...(address !== undefined ? { address } : {}) };
  return { ...empty, parts: [{ ...part, pins: connectPart(empty, catalog, part).pins }] };
}
const net = (p: ProjectState) => buildNetlist(p, catalog, { boardName: (id) => id, partName: (m) => m });
/** The net of a pin of the chip, by its number. */
const at = (n: Netlist, num: string) => n.components.find((c) => c.part === "p1")?.pins.find((p) => p.num === num)?.net;
const values = (n: Netlist, note: string) => n.components.filter((c) => c.note?.startsWith(note)).map((c) => c.value);

describe("a part as a module or as a chip (Línea P, P1)", () => {
  it("has the first five parts in both forms", () => {
    expect(CHIPS).toEqual(expect.arrayContaining(["bmi270", "bme688", "bmm350", "mcp3008", "tmp102"]));
  });

  for (const id of CHIPS) {
    it(`${id}: with no form chosen nothing changes; the code is the same in both`, () => {
      const plain = project(id, undefined);
      expect(net(project(id, { form: "breakout" }))).toEqual(net(plain));
      expect(pinMapCode(project(id, { form: "chip" }), ESP, catalog)).toBe(pinMapCode(plain, ESP, catalog));
    });

    it(`${id}: the chip comes complete, and taking out any one thing is told and fixed`, () => {
      const chip = catalog.module(id)?.forms?.chip;
      if (!chip) throw new Error(id);
      const whole = project(id, { form: "chip" });
      const faults = (p: ProjectState) => checkWiring(p, catalog).filter((w) => w.kind.startsWith("chip"));
      expect(faults(whole)).toEqual([]);
      // Every pin of the package is in the netlist, on the net its table says.
      const parts = net(whole).components.find((c) => c.part === "p1");
      expect(parts?.pins.map((p) => p.num)).toEqual(chip.pins.map((p) => p.num));
      expect(parts?.footprint).toBe(chip.footprint);
      for (const need of chip.needs) {
        if (need.kind === "i2c-pullups") continue;
        const broken = project(id, { form: "chip", omit: [need.id] });
        const [w, ...more] = faults(broken);
        expect(more, need.id).toEqual([]);
        expect(w?.kind, need.id).toBe(need.kind === "regulator" ? "chipSupply" : "chipMissing");
        const fixed = w ? fixOf(broken, catalog, w) : null;
        expect(fixed && faults(fixed), need.id).toEqual([]);
      }
    });
  }

  it("ties the address pin where the data sheet says for each address", () => {
    const strap = (address: number) => at(net(project("tmp102", { form: "chip" }, ESP, address)), "4");
    expect([0x48, 0x49, 0x4a, 0x4b].map(strap)).toEqual(["GND", "+3V3", "SDA", "SCL"]);
    expect(at(net(project("bmi270", { form: "chip" })), "1")).toBe("GND");
    expect(at(net(project("bmi270", { form: "chip" }, ESP, 0x69)), "1")).toBe("+3V3");
  });

  it("feeds the BMM350's core from its own 1.8 V, and says 3.3 V breaks it", () => {
    const n = net(project("bmm350", { form: "chip" }));
    expect(at(n, "C1")).toBe("+1V8");
    expect(at(n, "B3")).toBe("+3V3");
    expect(n.nets.find((x) => x.name === "+1V8")?.volts).toBe(1.8);
    expect(values(n, "chip-regulator:")).toEqual(["AP2112K-1.8"]);
    expect(values(n, "chip-regulator-cap")).toEqual(["1u", "1u"]);
    expect(values(n, "chip-capacitor")).toEqual(["2.2u"]);
    const bare = project("bmm350", { form: "chip", omit: ["vdd-1v8"] });
    expect(at(net(bare), "C1")).toBe("+3V3");
    expect(checkWiring(bare, catalog).find((w) => w.kind === "chipSupply")).toMatchObject({ pin: "VDD", volts: 3.3, max: 1.98 });
  });

  it("on a 5 V board, takes 3.3 V for the supply and says its signals do not stand 5 V", () => {
    const uno = project("bmi270", { form: "chip" }, UNO);
    expect(at(net(uno), "8")).toBe("+3V3");
    expect(checkWiring(uno, catalog).filter((w) => w.kind.startsWith("chip"))).toEqual([{ kind: "chipLevel", part: "p1", logic: 5, max: 3.6 }]);
    // The MCP3008 works at 5 V: nothing to say.
    expect(checkWiring(project("mcp3008", { form: "chip" }, UNO), catalog).filter((w) => w.kind.startsWith("chip"))).toEqual([]);
  });

  it("still asks for the bus's pull-ups when the student took them out", () => {
    const p = { ...project("tmp102", { form: "chip" }), pullups: { [ESP]: false } };
    expect(checkWiring(p, catalog, { hasPullups: () => false }).map((w) => w.kind)).toContain("i2cNoPullups");
  });

  it("writes capacitors as people do", () => {
    expect(["100n", "2.2u", "15p"].map((v) => farads(v))).toEqual(["100 nF", "2.2 µF", "15 pF"]);
  });
});
