import { describe, expect, it } from "vitest";
import { BOARDS } from "@/platform/board-registry";
import { type ChipFacts, compareRows, differences, parseIds, sameValue } from "./board-compare";

const board = (id: string) => {
  const b = BOARDS.get(id);
  if (!b) throw new Error(`no board ${id}`);
  return b;
};
const chip = (name: string, power: [string, number][]): ChipFacts => ({
  name,
  headline: [{ value: 240, unit: "MHz", label: "Top CPU clock" }],
  power: [...power.map(([n, typ]) => ({ name: n, currentMa: { typ } })), { name: "Unpublished" }],
});

describe("the board comparison", () => {
  const esp = { board: board("esp32-s3-devkitc1"), chip: chip("ESP32-S3", [["Active", 340], ["Deep-sleep", 0.008]]), sensors: [] };
  const imv2 = { board: board("im-v2"), chip: chip("ESP32-S3", [["Active", 340], ["Deep-sleep", 0.008]]), sensors: ["BMI270", "BME688"] };
  const uno = { board: board("arduino-uno-r3"), chip: chip("ATmega328P", [["Active", 5.2], ["Power-down", 0.0001]]), sensors: [] };

  it("marks what differs and what two boards on the same chip share", () => {
    const rows = compareRows([esp, imv2]);
    const row = (key: string) => rows.find((r) => r.key === key);
    expect(row("chip")?.differs).toBe(false);
    expect(row("powerLow")?.differs).toBe(false);
    expect(row("sensors")?.differs).toBe(true);
    expect(row("size")?.differs).toBe(true);
  });

  it("takes the highest and lowest published modes, never an unpublished one", () => {
    const rows = compareRows([uno]);
    expect(rows.find((r) => r.key === "powerHigh")?.values[0]).toEqual({ kind: "mode", name: "Active", ma: 5.2 });
    expect(rows.find((r) => r.key === "powerLow")?.values[0]).toEqual({ kind: "mode", name: "Power-down", ma: 0.0001 });
    expect(rows.find((r) => r.key === "powerModes")?.values[0]).toEqual({ kind: "num", n: 2 });
  });

  it("knows the Uno works at 5 V and the DevKitC at 3.3 V", () => {
    const logic = compareRows([uno, esp]).find((r) => r.key === "logic");
    expect(logic?.values).toEqual([
      { kind: "num", n: 5, unit: "V" },
      { kind: "num", n: 3.3, unit: "V" },
    ]);
    expect(logic?.differs).toBe(true);
  });

  it("groups the boards by the value they share in the summary, headline numbers aside", () => {
    const diff = differences(compareRows([esp, imv2, uno]));
    expect(diff.some((d) => d.key === "headline")).toBe(false);
    const chipRow = diff.find((d) => d.key === "chip");
    expect(chipRow?.groups.map((g) => g.boards)).toEqual([[0, 1], [2]]);
  });

  it("compares lists without regard to order", () => {
    expect(sameValue({ kind: "list", items: ["a", "b"] }, { kind: "list", items: ["b", "a"] })).toBe(true);
  });

  it("reads ?ids= as known boards, each once, at most four", () => {
    const known = (id: string) => BOARDS.has(id);
    expect(parseIds("im-v2, nope,im-v2,arduino-uno-r3", known)).toEqual(["im-v2", "arduino-uno-r3"]);
    expect(parseIds(null, known)).toEqual([]);
    expect(parseIds([...BOARDS.keys()].join(","), known)).toHaveLength(4);
  });
});
