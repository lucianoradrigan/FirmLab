import { describe, expect, it } from "vitest";
import { type ChoiceId, CHOICES, type Design, EMPTY, RECOMMENDED, review, STEPS } from "@/domain/circuit/minimal";
import en from "@/locales/en/circuits.json";
import es from "@/locales/es/circuits.json";

const at = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((x, k) => (typeof x === "object" && x !== null ? (x as Record<string, unknown>)[k] : undefined), o);

/** Every finding there can be: each choice's options on the recommended and on the empty design, in each variant. */
function everyFinding(): Map<string, readonly string[]> {
  const out = new Map<string, readonly string[]>();
  for (const base of [EMPTY, RECOMMENDED])
    for (const variant of CHOICES.variant)
      for (const [id, options] of Object.entries(CHOICES))
        for (const value of options) for (const f of review({ ...base, variant, [id]: value } as Design)) out.set(f.id, Object.keys(f.values ?? {}));
  // Two at once: a slow supply without the capacitor, and an RC too slow to matter.
  for (const f of review({ ...RECOMMENDED, enR: "100k", enC: "10u" })) out.set(f.id, Object.keys(f.values ?? {}));
  return out;
}

describe.each([
  ["en", en],
  ["es", es],
])("the circuits' texts (%s)", (_, texts) => {
  it("has every step, choice and option", () => {
    for (const s of STEPS) expect(at(texts, `minimal.steps.${s.id}.title`), s.id).toBeTypeOf("string");
    for (const id of Object.keys(CHOICES) as ChoiceId[]) {
      expect(at(texts, `minimal.choices.${id}.label`), id).toBeTypeOf("string");
      expect(Object.keys(at(texts, `minimal.choices.${id}.options`) as object).sort(), id).toEqual([...CHOICES[id]].sort());
    }
  });

  it("explains every finding there can be, with the figures it asks for, and none that cannot be", () => {
    const found = everyFinding();
    for (const [id, values] of found) {
      const text = String(at(texts, `minimal.findings.${id}.text`));
      expect(at(texts, `minimal.findings.${id}.title`), id).toBeTypeOf("string");
      expect([...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).every((k) => values.includes(k ?? "")), id).toBe(true);
    }
    expect(Object.keys(texts.minimal.findings).filter((id) => !found.has(id))).toEqual([]);
  });
});
