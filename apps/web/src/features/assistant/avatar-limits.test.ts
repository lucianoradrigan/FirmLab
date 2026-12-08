import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import limits from "./avatar-limits.json";

// The hands' movements must stay inside the extremes tools/avatar/compare.mjs proved free of
// holes (Etapa 14.1). This reads avatar.module.css itself: every keyframe named arm-left-… or
// arm-right-…, and every rule whose selector names #arm-left or #arm-right.
const css = readFileSync(resolve(__dirname, "avatar.module.css"), "utf8");
const ARMS = ["arm-left", "arm-right"] as const;

/** The transform values that move one hand: rotations in degrees and vertical moves in px. */
function movesOf(arm: (typeof ARMS)[number]) {
  const rotate: number[] = [];
  const translateY: number[] = [];
  const blocks: string[] = [];
  for (const m of css.matchAll(new RegExp(`@keyframes ${arm}-[\\w-]+\\s*\\{([\\s\\S]*?)\\n\\}`, "g"))) blocks.push(m[1] ?? "");
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] ?? "").includes(`#${arm})`)) blocks.push(m[2] ?? "");
  }
  for (const block of blocks) {
    for (const r of block.matchAll(/rotate\((-?[\d.]+)deg\)/g)) rotate.push(Number(r[1]));
    for (const t of block.matchAll(/translateY\((-?[\d.]+)px\)/g)) translateY.push(Number(t[1]));
  }
  return { rotate, translateY, blocks: blocks.length };
}

describe("PhD Radrigan's hands stay inside the proven limits", () => {
  it.each(ARMS)("%s", (arm) => {
    const { rotate, translateY, blocks } = movesOf(arm);
    const limit = limits[arm];
    expect(blocks).toBeGreaterThan(0);
    for (const deg of rotate) {
      expect(deg).toBeGreaterThanOrEqual(limit.rotate[0] ?? 0);
      expect(deg).toBeLessThanOrEqual(limit.rotate[1] ?? 0);
    }
    for (const px of translateY) {
      expect(px).toBeGreaterThanOrEqual(limit.translateY[0] ?? 0);
      expect(px).toBeLessThanOrEqual(limit.translateY[1] ?? 0);
    }
  });
});
