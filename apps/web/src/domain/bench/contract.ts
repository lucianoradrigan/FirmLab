// Etapa 28B.1: the contract between the parts' 3D models (made in the firmlab-modelos workshop,
// Etapa 28A) and the bench, checked on a GLB's bytes. Pure and without path aliases, so the
// installer (tools/models/instalar-piezas.ts, run by Node with type stripping) and the tests share it.
//
// The contract (§2 of the stage documents): glTF 2.0 binary, metres, y up, front towards +z; one root
// node named after the part, not turned or scaled; the origin at the centre of the part's base;
// `pin:<name>` empties at the tips of the legs, named as the netlist names the part's pins, the legs
// that go into a breadboard on the 2.54 mm grid and below y = 0; `emit:<name>` meshes with emissive 0;
// `anim:<name>` nodes with their axis and range in extras; `screen:<name>` planes with UVs 0–1; a
// breadboard's grid (holes and which are joined) in its root's extras.

export const PITCH_M = 0.00254;
const TOL_M = 0.00003;

export interface GltfNode {
  name?: string;
  children?: number[];
  mesh?: number;
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  matrix?: number[];
  extras?: Record<string, unknown>;
}
interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  count: number;
  componentType: number;
  type: string;
  min?: number[];
  max?: number[];
}
export interface Gltf {
  asset?: { copyright?: string };
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: GltfNode[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number; material?: number }[] }[];
  materials?: { name?: string; emissiveFactor?: number[] }[];
  accessors?: Accessor[];
  bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  images?: { bufferView?: number; mimeType?: string }[];
  extensionsUsed?: string[];
}

export interface ParsedGlb {
  readonly gltf: Gltf;
  readonly bin: Uint8Array;
  readonly bytes: number;
}

export function parseGlb(data: Uint8Array): ParsedGlb {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error("not a GLB");
  let offset = 12;
  let gltf: Gltf | null = null;
  let bin: Uint8Array = new Uint8Array(0);
  while (offset < data.byteLength) {
    const size = view.getUint32(offset, true);
    const kind = view.getUint32(offset + 4, true);
    const chunk = data.subarray(offset + 8, offset + 8 + size);
    if (kind === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(chunk)) as Gltf;
    else if (kind === 0x004e4942) bin = chunk;
    offset += 8 + size;
  }
  if (!gltf) throw new Error("GLB without JSON");
  return { gltf, bin, bytes: data.byteLength };
}

type M4 = number[];
const ident = (): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: M4, b: M4): M4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
}
function local(n: GltfNode): M4 {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0,
    2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0,
    tx!, ty!, tz!, 1,
  ];
}
const apply = (m: M4, p: readonly number[]): [number, number, number] => [
  m[0]! * p[0]! + m[4]! * p[1]! + m[8]! * p[2]! + m[12]!,
  m[1]! * p[0]! + m[5]! * p[1]! + m[9]! * p[2]! + m[13]!,
  m[2]! * p[0]! + m[6]! * p[1]! + m[10]! * p[2]! + m[14]!,
];

/** Every node's world matrix (by index). */
export function worldMatrices(g: Gltf): Map<number, M4> {
  const out = new Map<number, M4>();
  const scene = g.scenes[g.scene ?? 0];
  const stack: [number, M4][] = (scene?.nodes ?? []).map((i) => [i, ident()]);
  while (stack.length) {
    const [i, parent] = stack.pop()!;
    const m = mul(parent, local(g.nodes[i]!));
    out.set(i, m);
    for (const c of g.nodes[i]!.children ?? []) stack.push([c, m]);
  }
  return out;
}

/** A mesh node's bounds in the model's frame (from the POSITION accessors' min and max). */
function meshBounds(g: Gltf, i: number, m: M4): { lo: number[]; hi: number[] } | null {
  const node = g.nodes[i]!;
  if (node.mesh === undefined) return null;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of g.meshes![node.mesh]!.primitives) {
    const acc = g.accessors![p.attributes["POSITION"]!]!;
    if (!acc.min || !acc.max) continue;
    for (const cx of [acc.min[0]!, acc.max[0]!])
      for (const cy of [acc.min[1]!, acc.max[1]!])
        for (const cz of [acc.min[2]!, acc.max[2]!]) {
          const w = apply(m, [cx, cy, cz]);
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k]!, w[k]!);
            hi[k] = Math.max(hi[k]!, w[k]!);
          }
        }
  }
  return { lo, hi };
}

function floats(p: ParsedGlb, index: number): Float32Array {
  const acc = p.gltf.accessors![index]!;
  const view = p.gltf.bufferViews![acc.bufferView!]!;
  const width = acc.type === "VEC2" ? 2 : acc.type === "VEC3" ? 3 : 1;
  const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Float32Array(acc.count * width);
  const dv = new DataView(p.bin.buffer, p.bin.byteOffset + start);
  const stride = view.byteStride ?? width * 4;
  for (let i = 0; i < acc.count; i++) for (let k = 0; k < width; k++) out[i * width + k] = dv.getFloat32(i * stride + k * 4, true);
  return out;
}

function imageSize(p: ParsedGlb, bufferView: number): [number, number] {
  const view = p.gltf.bufferViews![bufferView]!;
  const d = p.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  if (d[0] === 0x89 && d[1] === 0x50) {
    const dv = new DataView(d.buffer, d.byteOffset);
    return [dv.getUint32(16), dv.getUint32(20)];
  }
  if (d[0] === 0xff && d[1] === 0xd8) {
    let i = 2;
    const dv = new DataView(d.buffer, d.byteOffset);
    while (i < d.length) {
      const marker = d[i + 1]!;
      const size = dv.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xc2) return [dv.getUint16(i + 7), dv.getUint16(i + 5)];
      i += 2 + size;
    }
  }
  return [0, 0];
}

export interface PartFacts {
  readonly id: string;
  /** Pin tips in the part's frame, in millimetres. */
  readonly pins: Readonly<Record<string, readonly [number, number, number]>>;
  readonly emit: Readonly<Record<string, string | null>>;
  readonly anim: Readonly<Record<string, { axis: "x" | "y" | "z"; min: number; max: number; unit: "grados" | "m"; at: readonly [number, number, number] }>>;
  readonly screen: readonly string[];
  /** Size of the whole model (mm). */
  readonly size: readonly [number, number, number];
  readonly triangles: number;
  readonly bytes: number;
  readonly root: Readonly<Record<string, unknown>>;
}

/** What the bench needs from a model, read once from its file. */
export function partFacts(p: ParsedGlb): PartFacts {
  const g = p.gltf;
  const world = worldMatrices(g);
  const rootIndex = g.scenes[g.scene ?? 0]!.nodes[0]!;
  const pins: Record<string, [number, number, number]> = {};
  const emit: Record<string, string | null> = {};
  const anim: Record<string, PartFacts["anim"][string]> = {};
  const screen: string[] = [];
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;
  g.nodes.forEach((n, i) => {
    const m = world.get(i);
    if (!m) return;
    const name = n.name ?? "";
    const at = apply(m, [0, 0, 0]).map((v) => Math.round(v * 1e5) / 100) as [number, number, number];
    if (name.startsWith("pin:")) pins[name.slice(4)] = at;
    if (name.startsWith("emit:")) emit[name.slice(5)] = typeof n.extras?.["color"] === "string" ? (n.extras["color"] as string) : null;
    if (name.startsWith("anim:")) {
      const x = n.extras ?? {};
      anim[name.slice(5)] = { axis: x["eje"] as "x", min: x["min"] as number, max: x["max"] as number, unit: x["unidad"] as "grados", at };
    }
    if (name.startsWith("screen:")) screen.push(name.slice(7));
    const b = meshBounds(g, i, m);
    if (b)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, b.lo[k]!);
        hi[k] = Math.max(hi[k]!, b.hi[k]!);
      }
    if (n.mesh !== undefined)
      for (const prim of g.meshes![n.mesh]!.primitives)
        triangles += Math.floor(g.accessors![prim.indices ?? prim.attributes["POSITION"]!]!.count / 3);
  });
  return {
    id: g.nodes[rootIndex]!.name ?? "",
    pins,
    emit,
    anim,
    screen,
    size: [0, 1, 2].map((k) => Math.round((hi[k]! - lo[k]!) * 1e5) / 100) as [number, number, number],
    triangles,
    bytes: p.bytes,
    root: g.nodes[rootIndex]!.extras ?? {},
  };
}

export interface ContractRules {
  /** Pins the netlist must find (a module's signals and the pins netlist.ts adds). */
  readonly required: readonly string[];
  /** Other legs the part really has (a button's second pair, an LCD's pins…). */
  readonly allowed?: readonly string[];
  /** Plugs into a breadboard: its tips under y = 0. */
  readonly breadboard: boolean;
  readonly maxTriangles: number;
  readonly maxKb: number;
  readonly maxTexture: number;
}

/** The contract's failures for one model, in plain words (empty: it may be installed). */
export function checkContract(p: ParsedGlb, rules: ContractRules): string[] {
  const g = p.gltf;
  const errors: string[] = [];
  const roots = g.scenes[g.scene ?? 0]?.nodes ?? [];
  if (roots.length !== 1) return ["the scene must have exactly one root node"];
  const root = g.nodes[roots[0]!]!;
  if (root.rotation || root.scale || root.matrix) errors.push("the root node must not be turned or scaled");
  if (root.extras?.["licencia"] !== "MIT") errors.push("the root node does not say MIT");
  const facts = partFacts(p);
  const longest = Math.max(...facts.size);
  if (!(longest > 2 && longest < 500)) errors.push(`size ${longest} mm: not in metres`);
  const names = Object.keys(facts.pins);
  for (const r of rules.required) if (!names.includes(r)) errors.push(`missing pin:${r}`);
  const allowed = new Set([...rules.required, ...(rules.allowed ?? [])]);
  for (const n of names) if (!allowed.has(n)) errors.push(`pin:${n} is not a pin of the part`);
  const first = names[0] ? facts.pins[names[0]]! : null;
  if (first)
    for (const n of names) {
      const q = facts.pins[n]!;
      for (const k of [0, 2]) {
        const d = (q[k]! - first[k]!) / 1000;
        if (Math.abs(d - Math.round(d / PITCH_M) * PITCH_M) > TOL_M) errors.push(`pin:${n} off the 2.54 mm grid`);
      }
      if (rules.breadboard && !(q[1] < 0 && q[1] > -9)) errors.push(`pin:${n}: its tip must be inside the breadboard`);
    }
  g.nodes.forEach((n) => {
    const name = n.name ?? "";
    if (name.startsWith("emit:")) {
      if (n.mesh === undefined) errors.push(`${name} is not a mesh`);
      else
        for (const prim of g.meshes![n.mesh]!.primitives) {
          const e = g.materials?.[prim.material ?? -1]?.emissiveFactor ?? [0, 0, 0];
          if (e.some((v) => v > 0)) errors.push(`${name}: emissive must start at 0`);
        }
    }
    if (name.startsWith("anim:")) {
      const x = n.extras ?? {};
      const ok = ["x", "y", "z"].includes(x["eje"] as string) && typeof x["min"] === "number" && typeof x["max"] === "number" && (x["min"] as number) < (x["max"] as number) && ["grados", "m"].includes(x["unidad"] as string);
      if (!ok) errors.push(`${name}: extras need an axis, min < max and a unit`);
    }
    if (name.startsWith("screen:")) {
      const prim = n.mesh !== undefined ? g.meshes![n.mesh]!.primitives[0] : undefined;
      const uvIndex = prim?.attributes["TEXCOORD_0"];
      if (uvIndex === undefined) errors.push(`${name}: no UVs`);
      else {
        const uv = floats(p, uvIndex);
        const min = Math.min(...uv);
        const max = Math.max(...uv);
        if (min < -1e-4 || max > 1 + 1e-4 || min > 1e-3 || max < 1 - 1e-3) errors.push(`${name}: UVs must run from 0 to 1`);
      }
    }
  });
  if (root.extras?.["tipo"] === "protoboard") errors.push(...checkBreadboardGrid(root.extras));
  if (facts.triangles > rules.maxTriangles) errors.push(`${facts.triangles} triangles > ${rules.maxTriangles}`);
  if (p.bytes / 1024 > rules.maxKb) errors.push(`${Math.round(p.bytes / 1024)} KB > ${rules.maxKb} KB`);
  for (const img of g.images ?? []) {
    if (img.bufferView === undefined) continue;
    const [w, h] = imageSize(p, img.bufferView);
    if (Math.max(w, h) > rules.maxTexture) errors.push(`texture ${w}×${h} > ${rules.maxTexture} px`);
  }
  return errors;
}

/** A breadboard's grid: every hole on the pitch and in exactly one group of joined holes. */
export function checkBreadboardGrid(x: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const holes = (x["agujeros"] ?? {}) as Record<string, [number, number]>;
  const groups = (x["conexiones"] ?? []) as { id: string; agujeros: string[] }[];
  const a1 = x["a1"] as number[] | undefined;
  if (!a1) return ["breadboard without a1"];
  if (Object.keys(holes).length !== x["puntos"]) errors.push("breadboard: the number of holes does not match 'puntos'");
  for (const [name, [hx]] of Object.entries(holes)) {
    const d = hx - a1[0]!;
    if (Math.abs(d - Math.round(d / PITCH_M) * PITCH_M) > TOL_M) {
      errors.push(`breadboard: hole ${name} off the pitch`);
      break;
    }
  }
  const seen = new Map<string, number>();
  for (const g of groups) for (const h of g.agujeros) seen.set(h, (seen.get(h) ?? 0) + 1);
  if (seen.size !== Object.keys(holes).length || [...seen.values()].some((v) => v !== 1)) errors.push("breadboard: every hole must be in exactly one group");
  return errors;
}
