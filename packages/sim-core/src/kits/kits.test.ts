import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { csv, DATA } from "./data.ts";
import { evidence, SCENES } from "./faults.ts";

// Línea P, P6: the kits' files are what the models give today. UPDATE_KITS=1 writes them. The systems labs run their
// real programs for minutes of emulated time: CHECK_KITS=1 (make lab-kits-check) repeats them all, and the everyday
// run three of them.
const KITS = new URL("../../../../packs/lab-kits/", import.meta.url);
function same(path: string, text: string) {
  const url = new URL(path, KITS);
  if (process.env["UPDATE_KITS"] === "1") writeFileSync(url, text);
  expect(existsSync(url) ? readFileSync(url, "utf8") : "", path).toBe(text);
}

describe("the lab kits' data and evidence", { timeout: 600_000 }, () => {
  const update = process.env["UPDATE_KITS"] === "1";
  const every = update || process.env["CHECK_KITS"] === "1";
  const quick = (id: string) => every || !id.startsWith("SYS") || ["SYS-02", "SYS-04", "SYS-12"].includes(id);
  it.each(Object.keys(DATA).filter(quick))("%s: its CSV", (id) => {
    const t = DATA[id]!();
    for (const row of t.rows) {
      expect(row).toHaveLength(t.head.length);
      for (const v of row) if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
    }
    expect(t.rows.length).toBeGreaterThanOrEqual(5);
    same(`data/${id}.csv`, csv(t));
  });
  it.each(Object.keys(SCENES).filter(quick))("%s: what its faulty program does", (id) => same(`evidence/${id}.txt`, evidence(id)));
});
