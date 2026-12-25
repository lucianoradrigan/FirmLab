import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { collectHandbookLabs } from "./handbook.ts";

// C3.8: a handbook lab that does not build is shown with the corrected file; the handbook stays as it is.
const HANDBOOK = resolve(process.cwd(), "../../packs/courses/firmware-v9/source/lab_projects/09_expanded");
const FIXES = resolve(process.cwd(), "../../packs/firmware/handbook-fixes");

describe("the handbook's corrected files", () => {
  const files = readdirSync(FIXES, { recursive: true, encoding: "utf8" }).filter((f) => f.includes("/") && statSync(join(FIXES, f)).isFile());

  it("each corrects a file the handbook has, and is still needed", () => {
    expect(files).toEqual(["ESP-25/main/main.c"]);
    for (const f of files) {
      expect(existsSync(join(HANDBOOK, f)), f).toBe(true);
      expect(readFileSync(join(FIXES, f), "utf8"), `${f}: the handbook has the fix, delete this one`).not.toBe(readFileSync(join(HANDBOOK, f), "utf8"));
    }
  });

  it("shows ESP-25 with uart_set_pin's five arguments, and the other labs as they are", () => {
    const pins = (fixes?: string) => {
      const text = collectHandbookLabs(HANDBOOK, {}, fixes).find((e) => e.env === "ESP-25")!.files.find((f) => f.path === "ESP-25/main/main.c")!.text;
      return /uart_set_pin\(([^)]*)\)/.exec(text)![1]!.split(",").length;
    };
    expect([pins(), pins(FIXES)]).toEqual([7, 5]);
    const [before, after] = [collectHandbookLabs(HANDBOOK), collectHandbookLabs(HANDBOOK, {}, FIXES)];
    expect(after.filter((e, i) => JSON.stringify(e) !== JSON.stringify(before[i])).map((e) => e.env)).toEqual(["ESP-25"]);
  });
});
