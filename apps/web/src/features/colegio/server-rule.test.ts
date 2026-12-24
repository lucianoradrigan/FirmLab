import { describe, expect, it } from "vitest";
import { COLEGIO_PARTS, LIPO_CELLS } from "@/content/colegio/projects";
import en from "@/locales/en/colegio.json";
import { catalog } from "@/platform/module-registry";
import server from "../../../../api/firmlab_api/assistant/colegio_power.py?raw";
import { KIT, motorLimit } from "./lipo";
import { HOLDER } from "./power";

// C1.7: the power rule is written twice, here for the pages and in the server for the tutor. The
// numbers and the parts must be the same ones (the texts are judged by the tutor's rule in
// apps/api/tests/test_colegio_web_texts.py).
const constant = (name: string): number => {
  const m = new RegExp(`^${name} = ([\\d.]+)$`, "m").exec(server);
  if (!m) throw new Error(`${name} is not in colegio_power.py`);
  return Number(m[1]);
};
const prompt = (name: string): string => {
  const m = new RegExp(`^${name} = \\(\\n([\\s\\S]*?)\\n\\)$`, "m").exec(server);
  if (!m?.[1]) throw new Error(`${name} is not in colegio_power.py`);
  return m[1].replaceAll(/"\s*\n\s*"/g, "");
};

describe("the server's power rule and the web's (C1.7)", () => {
  it("has the holder's volts", () => {
    expect(catalog.module(HOLDER)?.source?.volts).toBe(constant("HOLDER_VOLTS"));
    expect(prompt("PROMPT")).toContain("three AA cells (4.5 V)");
  });

  it("stops at the same pack: the largest of the kit, full, is the server's limit", () => {
    const full = LIPO_CELLS.map((c) => motorLimit(c).full);
    expect(Math.max(...full)).toBe(constant("LIPO_MAX_VOLTS"));
    for (const c of LIPO_CELLS) {
      expect(catalog.module(`lipo-${c}s`)?.source?.max).toBe(motorLimit(c).full);
      expect(prompt("PROMPT_LIPO")).toContain(`${c}S`);
    }
  });

  it("asks for the same kit and the same PWM limit", () => {
    const rule = prompt("PROMPT_LIPO");
    const said: Readonly<Record<(typeof KIT)[number], string>> = { protection: "protection circuit", fuse: "a fuse", switch: "a switch", connector: "a keyed connector", adult: "an adult present" };
    for (const k of KIT) expect(rule, k).toContain(said[k]);
    expect(rule).toContain(`(a 6 V motor on 3S: ${Math.floor(motorLimit(3).duty * 100)}%)`);
  });

  it("offers no other supply in the parts of School", () => {
    const supplies = COLEGIO_PARTS.filter((id) => catalog.module(id)?.source !== undefined);
    expect(supplies).toEqual([HOLDER]);
    expect(en.power.motors).toContain("3 AA cells (4.5 V)");
  });
});
