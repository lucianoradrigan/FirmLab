import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { anyValue, garble, mutate, randomFrom } from "./generated.ts";
import { kitToBoard, readKit, splitCsv, validateKit } from "./kit.ts";
import { McuPackSchema } from "./mcu.ts";

// C2.6: damaged board kits. Each one is accepted or explained, never thrown. FUZZ_CASES=100000 for a long run.
const CASES = Number(process.env.FUZZ_CASES ?? 4000);
const SEEDS = [1, 2, 3, 4];
const text = (path: string) => readFileSync(new URL(`../../../packs/${path}`, import.meta.url), "utf8");
const mcus = new Map(["esp32s3", "stm32g474"].map((id) => [id, McuPackSchema.parse(JSON.parse(text(`mcus/${id}/mcu.json`)))]));
const board: unknown = JSON.parse(text("boards/_template/board.json"));
const pins = text("boards/_template/pins.csv");

it.each(SEEDS)("a damaged kit is explained, and an accepted one can be drawn (seed %i)", (seed) => {
  const r = randomFrom(seed);
  let accepted = 0;
  for (let i = 0; i < CASES / SEEDS.length; i++) {
    const b = i % 3 === 0 ? board : i % 20 === 1 ? anyValue(r) : mutate(r, board);
    const csv = i % 3 === 1 ? pins : garble(r, pins);
    try {
      const report = validateKit({ board: b, pinsCsv: csv, files: { "images/top.svg": { size: 1000 } }, mcus });
      for (const issue of report.issues) expect(issue.step && issue.code && issue.message).toBeTruthy();
      const read = readKit(b, csv);
      if (report.kit && report.issues.length === 0) {
        accepted++;
        expect(read).not.toBeNull();
      }
      const mcu = read && mcus.get(read.kit.mcu);
      if (mcu) kitToBoard(read.kit, read.pins, mcu, "catalog", (path) => path);
      expect(splitCsv(csv).every((row) => row.length > 0)).toBe(true);
    } catch (e) {
      throw new Error(`seed ${seed}, case ${i}: ${JSON.stringify({ b, csv }).slice(0, 10_000)}`, { cause: e });
    }
  }
  expect(accepted).toBeGreaterThan(0);
}, 20_000 + CASES);
