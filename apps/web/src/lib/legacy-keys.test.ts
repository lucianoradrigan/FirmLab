import { describe, expect, it } from "vitest";
import { migrateLegacyKeys, renamedKey } from "./legacy-keys";

function storageWith(entries: Record<string, string>): Storage {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  };
}

describe("the keys from before the rename", () => {
  it("names the new key", () => {
    expect(renamedKey("embedded-ia-board")).toBe("firmlab-board");
    expect(renamedKey("embedded-ia.theory.read")).toBe("firmlab.theory.read");
    expect(renamedKey("firmlab-board")).toBeNull();
    expect(renamedKey("esp-labs-progress")).toBeNull();
  });

  it("copies what a student saved, keeps the old keys and never overwrites a new one", () => {
    const s = storageWith({
      "embedded-ia-board": '"nucleo-g474re"',
      "embedded-ia-projects": '[{"id":"p1"}]',
      "embedded-ia.theory.read": '{"u1":true}',
      "embedded-ia-pcb-ticks": '{"a":true}',
      "firmlab-pcb-ticks": '{"b":true}',
      "esp-labs-done": "[1]",
    });
    expect(migrateLegacyKeys(s)).toBe(3);
    expect(s.getItem("firmlab-board")).toBe('"nucleo-g474re"');
    expect(s.getItem("firmlab-projects")).toBe('[{"id":"p1"}]');
    expect(s.getItem("firmlab.theory.read")).toBe('{"u1":true}');
    expect(s.getItem("firmlab-pcb-ticks")).toBe('{"b":true}');
    expect(s.getItem("embedded-ia-board")).toBe('"nucleo-g474re"');
    expect(s.getItem("esp-labs-done")).toBe("[1]");
    expect(migrateLegacyKeys(s)).toBe(0);
  });
});
