import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkUserPart } from "./user-part.ts";

// The shared cases (fixtures/user-part-cases.json); apps/api (test_user_parts.py) runs the same.
interface Case {
  readonly name: string;
  readonly patch: Record<string, unknown>;
  readonly remove?: readonly string[];
  readonly expect: readonly string[];
}
const fixtures = JSON.parse(readFileSync(new URL("../fixtures/user-part-cases.json", import.meta.url), "utf8")) as {
  taken: string[];
  base: Record<string, unknown>;
  cases: Case[];
};

function patched(c: Case): Record<string, unknown> {
  const out: Record<string, unknown> = { ...fixtures.base, ...c.patch };
  for (const k of c.remove ?? []) delete out[k];
  return out;
}

describe("user parts", () => {
  it.each(fixtures.cases)("$name", (c) => {
    const report = checkUserPart(patched(c), new Set(fixtures.taken));
    expect([...new Set(report.issues.map((i) => i.code))].sort()).toEqual([...new Set(c.expect)].sort());
    expect(report.part === null).toBe(c.expect.length > 0);
  });
});
