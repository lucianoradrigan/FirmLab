// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BOARDS } from "@/platform/board-registry";
import { modelFile } from "./model-light";

// Etapa 20.7: the light models (board-lite.glb) are the full model with fewer triangles: the same
// frame, the same anchors and named parts, in the same places; the basic quality loads them.

const packs = resolve(__dirname, "../../../../../../packs/boards");

function gltf(path: string): { nodes: { name?: string; translation?: number[]; mesh?: number }[]; meshes: { primitives: { indices?: number; mode?: number }[] }[]; accessors: { count: number }[] } {
  const data = readFileSync(path);
  const n = data.readUInt32LE(12);
  return JSON.parse(data.subarray(20, 20 + n).toString("utf8"));
}
const triangles = (g: ReturnType<typeof gltf>) =>
  g.nodes.reduce((s, node) => s + (node.mesh === undefined ? 0 : (g.meshes[node.mesh]?.primitives ?? []).reduce((t, p) => t + (p.indices === undefined ? 0 : Math.floor((g.accessors[p.indices]?.count ?? 0) / 3)), 0)), 0);
const named = (g: ReturnType<typeof gltf>) => new Map(g.nodes.filter((x) => x.name && /^(anchor:|part:|pin|hole)/.test(x.name)).map((x) => [x.name, x.translation ?? [0, 0, 0]]));

describe("the light models (Etapa 20.7)", () => {
  it("loads the light model only in basic quality, and only when there is one", () => {
    expect(modelFile({ src: "a.glb", lite: "a-lite.glb" }, "basic")).toBe("a-lite.glb");
    expect(modelFile({ src: "a.glb", lite: "a-lite.glb" }, "high")).toBe("a.glb");
    expect(modelFile({ src: "a.glb" }, "basic")).toBe("a.glb");
  });

  for (const [board, full, lite] of [
    ["raspberry-pi-5", "models/board-cad.glb", "models/board-cad-lite.glb"],
    ["im-v2", "models/board.glb", "models/board-lite.glb"],
  ] as const) {
    it(`${board}: the pack declares it, and it keeps every anchor and named part where the full model has it`, () => {
      const pack = BOARDS.get(board);
      expect(pack && "lite" in pack.model3d && pack.model3d.lite).toBeTruthy();
      const a = gltf(resolve(packs, board, full));
      const b = gltf(resolve(packs, board, lite));
      const na = named(a);
      const nb = named(b);
      expect(na.size).toBeGreaterThan(5);
      for (const [name, at] of na) {
        const other = nb.get(name);
        expect(other, name).toBeDefined();
        at.forEach((v, i) => expect(Math.abs(v - (other?.[i] ?? NaN)), name).toBeLessThanOrEqual(0.01));
      }
      // At most an eighth of the triangles: that is what makes it draw in software.
      expect(triangles(b)).toBeLessThan(triangles(a) / 8);
    });
  }
});
