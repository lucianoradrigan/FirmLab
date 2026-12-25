import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";
import { disposeStage } from "./webgl";

const fake = (isConnected: boolean) => ({ domElement: { isConnected }, forceContextLoss: vi.fn<() => void>(), dispose: vi.fn<() => void>() });
const empty = { traverse: () => undefined };

it("gives the context back only when the canvas has left the page", () => {
  const here = fake(true);
  disposeStage(here, empty);
  expect(here.dispose).toHaveBeenCalledOnce();
  expect(here.forceContextLoss).not.toHaveBeenCalled();
  const gone = fake(false);
  disposeStage(gone, empty);
  expect(gone.forceContextLoss).toHaveBeenCalledOnce();
});

it("releases what outlives the scene, three's lighting table too, before the renderer ends", () => {
  const order: string[] = [];
  const thing = (name: string, more = {}) => ({ ...more, dispose: () => void order.push(name) });
  const ramp = thing("ramp", { isTexture: true });
  const material = thing("material", { gradientMap: ramp, map: null, color: {} });
  const geometry = thing("geometry");
  const renderer = { ...fake(false), dispose: () => void order.push("renderer"), properties: { get: () => ({ uniforms: { dfgLUT: { value: thing("table") } } }) } };
  disposeStage(renderer, { traverse: (each) => [{}, { geometry, material }, { geometry, material: [material] }].forEach(each) });
  expect(order).toEqual(["geometry", "table", "ramp", "material", "renderer"]);
});

// The bench did not, and each project opened in 3D left its context and its page alive (C2.5).
it("every file that makes a WebGL renderer releases it", () => {
  const src = resolve(__dirname, "../..");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  const makers = files.filter((f) => /new \w+\.WebGLRenderer\(/.test(readFileSync(resolve(src, f), "utf8")));
  expect(makers.length).toBeGreaterThan(1);
  for (const f of makers) expect(readFileSync(resolve(src, f), "utf8"), f).toContain("disposeStage(this.renderer, this.scene)");
});
