import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as z from "zod/mini";

// The 3D models written by tools/board3d (Etapa 11.8) against the mechanical facts they were built
// from (packs/boards/<id>/mechanical.json, read from the official drawings): the outline, the
// mounting holes, header pin 1 and its pitch, within ±0.3 mm. Callouts land on their component
// because their anchors are nodes of the same model.

const boards = new URL("../../../packs/boards/", import.meta.url);
const TOLERANCE = 0.3;

const Mechanical = z.object({
  outline: z.object({ width: z.number(), height: z.number() }),
  holes: z.object({ diameter: z.number(), centres: z.array(z.tuple([z.number(), z.number()])) }),
  header: z.object({ pins: z.number(), pitch: z.number(), pin1: z.tuple([z.number(), z.number()]), evenRow: z.tuple([z.number(), z.number()]) }),
});

const Gltf = z.object({
  asset: z.object({ copyright: z.optional(z.string()) }),
  extras: z.object({ units: z.literal("mm"), width: z.number(), height: z.number() }),
  nodes: z.array(
    z.object({
      // Unnamed: the meshes under a packed model's named component nodes.
      name: z._default(z.string(), ""),
      translation: z.optional(z.tuple([z.number(), z.number(), z.number()])),
      extras: z.optional(z.object({ lights: z.optional(z.array(z.string())) })),
    }),
  ),
});

/** The glTF JSON chunk of a GLB. */
function readGlb(bytes: Buffer): z.infer<typeof Gltf> {
  expect(bytes.readUInt32LE(0)).toBe(0x46546c67);
  const length = bytes.readUInt32LE(12);
  expect(bytes.readUInt32LE(16)).toBe(0x4e4f534a);
  return Gltf.parse(JSON.parse(bytes.subarray(20, 20 + length).toString("utf8")));
}

describe.each(["raspberry-pi-5", "raspberry-pi-zero-2w"])("the 3D model of %s", (id) => {
  const folder = new URL(`${id}/`, boards);
  const facts = Mechanical.parse(JSON.parse(readFileSync(new URL("mechanical.json", folder), "utf8")));
  const file = new URL("models/board.glb", folder);
  const gltf = readGlb(readFileSync(file));
  const { width, height } = facts.outline;
  // Scene coordinates (x along the board from its centre, z across) → mm from the top-left corner.
  const at = (name: string): [number, number] => {
    const t = gltf.nodes.find((n) => n.name === name)?.translation;
    if (!t) throw new Error(`no node ${name} in ${id}/models/board.glb`);
    return [t[0] + width / 2, t[2] + height / 2];
  };
  const near = ([x, y]: readonly [number, number], [ex, ey]: readonly [number, number]) => {
    expect(Math.abs(x - ex)).toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(y - ey)).toBeLessThanOrEqual(TOLERANCE);
  };

  it("has the board's outline and stays small", () => {
    expect(gltf.extras.width).toBeCloseTo(width, 1);
    expect(gltf.extras.height).toBeCloseTo(height, 1);
    expect(statSync(file).size).toBeLessThan(5 * 1024 * 1024);
  });

  it("puts the mounting holes where the drawing does", () => {
    facts.holes.centres.forEach((centre, i) => near(at(`holecentre:${i + 1}`), centre));
  });

  it("puts header pin 1 and the 2.54 mm grid where the drawing does", () => {
    near(at("pin1:J8"), facts.header.pin1);
    const pins = gltf.nodes.filter((n) => /^(pin|pad):J8:\d+$/.test(n.name));
    expect(pins).toHaveLength(facts.header.pins);
    const pin = (n: number) => at(pins.find((p) => p.name.endsWith(`:J8:${n}`))?.name ?? "");
    near(pin(1), facts.header.pin1);
    near(pin(2), facts.header.evenRow);
    // Pin 39 is 19 pitches along from pin 1, on the same row.
    near(pin(39), [facts.header.pin1[0] + 19 * facts.header.pitch, facts.header.pin1[1]]);
  });

  it("anchors every callout of the pack on this model, within 3 mm of the one shown", () => {
    const pack = z
      .object({ parts: z.array(z.object({ id: z.string(), anchor: z.optional(z.tuple([z.number(), z.number(), z.number()])) })) })
      .parse(JSON.parse(readFileSync(new URL("board.json", folder), "utf8")));
    expect(pack.parts.length).toBeGreaterThan(0);
    for (const part of pack.parts) {
      const at = gltf.nodes.find((n) => n.name === `anchor:${part.id}`)?.translation;
      expect(at, part.id).toBeDefined();
      // This drawn model is the shown one, or the CAD model's fallback: same component either way.
      const gap = Math.hypot(...(at ?? [99, 99, 99]).map((v, i) => v - (part.anchor?.[i] ?? 0)));
      expect(gap, part.id).toBeLessThanOrEqual(3);
    }
  });
});

// Every model the course draws in the anchors' frame (mm, the PCB's centre, its top at y = 0): the
// pack says so, so the viewer places it without fitting, each callout's point is the model's own
// anchor node, and that node names the components it lights, which the model has.
describe.each([
  ["raspberry-pi-5", "pack"],
  ["raspberry-pi-zero-2w", "pack"],
  ["esp32-s3-wroom-1", "pack"],
  ["arduino-uno-r3", "kit"],
] as const)("the callouts of %s", (id, kind) => {
  const folder = new URL(`${id}/`, boards);
  const json: unknown = JSON.parse(readFileSync(new URL("board.json", folder), "utf8"));
  // The model the callouts are shown on (a pack's model3d.src, a kit's model file).
  const shown =
    kind === "pack"
      ? z.object({ model3d: z.object({ src: z.string() }) }).parse(json).model3d.src
      : z.object({ model: z.object({ file: z.string() }) }).parse(json).model.file;
  const gltf = readGlb(readFileSync(new URL(shown, folder)));
  const node = (name: string) => gltf.nodes.find((n) => n.name === name);
  const anchors: [string, readonly number[]][] =
    kind === "pack"
      ? z
          .object({ parts: z.array(z.object({ id: z.string(), anchor: z.tuple([z.number(), z.number(), z.number()]) })) })
          .parse(json)
          .parts.map((p) => [p.id, p.anchor])
      : z
          .object({ anchors: z.array(z.object({ part: z.string(), at: z.tuple([z.number(), z.number(), z.number()]) })) })
          .parse(json)
          .anchors.map((a) => [a.part, a.at]);

  it("declares the board frame, so the viewer does not refit the model", () => {
    const frame =
      kind === "pack"
        ? z.object({ model3d: z.object({ frame: z.optional(z.string()) }) }).parse(json).model3d.frame
        : z.object({ model: z.object({ frame: z.optional(z.string()) }) }).parse(json).model.frame;
    expect(frame).toBe("board");
  });

  it.each(anchors)("points %s at its own anchor node, which lights a component of the model", (part, at) => {
    const anchor = node(`anchor:${part}`);
    // Float32 in a packed model: equal to the thousandth of a millimetre.
    expect(anchor?.translation).toHaveLength(3);
    anchor?.translation?.forEach((v, i) => expect(v).toBeCloseTo(at[i] ?? NaN, 3));
    const lights = anchor?.extras?.lights ?? [];
    expect(lights.length).toBeGreaterThan(0);
    for (const name of lights) expect(node(name), `${part} lights ${name}`).toBeDefined();
  });
});

// The Raspberry Pi 5 is shown with the manufacturer's CAD model (tools/board3d/pi5.sh): it keeps
// the licence notice, says where it came from, stays within the size budget, and the course's
// drawn model is its fallback.
describe("the Raspberry Pi 5's CAD model", () => {
  const folder = new URL("raspberry-pi-5/", boards);
  const file = new URL("models/board-cad.glb", folder);
  const gltf = readGlb(readFileSync(file));
  const json: unknown = JSON.parse(readFileSync(new URL("board.json", folder), "utf8"));

  it("carries its licence and source", () => {
    expect(gltf.asset.copyright).toMatch(/Raspberry Pi Ltd, MIT/);
    expect(readFileSync(new URL("models/LICENSE-board-cad.txt", folder), "utf8")).toMatch(/MIT License/);
    const raw = JSON.parse(readFileSync(file).subarray(20, 20 + readFileSync(file).readUInt32LE(12)).toString("utf8")) as {
      extras: { sourceSha256: string; redesign?: string };
    };
    expect(raw.extras.sourceSha256).toMatch(/^[0-9a-f]{64}$/);
    // Etapa 19: the materials were redone (MIT allows it); the model and its licence file say so.
    expect(raw.extras.redesign).toMatch(/geometry and parts unchanged/);
    expect(readFileSync(new URL("models/LICENSE-board-cad.txt", folder), "utf8")).toMatch(/Modified \(FirmLab, Etapa 19/);
  });

  it("is the model shown, with the drawn one as fallback, and stays under 8 MB", () => {
    expect(json).toMatchObject({ model3d: { src: "models/board-cad.glb", frame: "board", fallback: "models/board.glb" } });
    expect(statSync(file).size).toBeLessThan(8 * 1024 * 1024);
  });
});
