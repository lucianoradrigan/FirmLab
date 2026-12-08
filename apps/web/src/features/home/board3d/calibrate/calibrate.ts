// The calibration mode's rules (development only, BoardExplorer with #…?calibrate): points picked on
// the model in the board frame's mm, and the file that carries them, checked against the model it
// was made on. Pure: no React, no three.js objects beyond plain vectors and names.

/** Scene units per millimetre: 1 unit = 10 mm (glb-scene.ts, the drawn models). */
const UNITS_PER_MM = 0.1;

export type Vec3 = readonly [number, number, number];

export interface CalibratedAnchor {
  /** The callout's part id (board.json `parts[].id`). */
  readonly part: string;
  /** Where its point goes, mm in the board frame (the value for `parts[].anchor`). */
  readonly at: Vec3;
  /** The surface's outward normal there, or null when the mesh has none. */
  readonly normal: Vec3 | null;
  /** The model node the point was picked on (its name in the file). */
  readonly node: string;
}

export interface CalibrationFile {
  readonly format: "firmlab-anchors";
  readonly version: 1;
  readonly boardId: string;
  /** The model the points were picked on: a file URL, or "procedural:<name>" for a drawn one. */
  readonly model: string;
  /** SHA-256 of the model file (hex), or null for a drawn model. */
  readonly modelSha256: string | null;
  readonly anchors: readonly CalibratedAnchor[];
}

/** What an imported file disagrees with: each makes its points suspect, not wrong for sure. */
export type CalibrationWarning =
  | { readonly kind: "otherBoard"; readonly boardId: string }
  | { readonly kind: "modelChanged" }
  | { readonly kind: "missingNode"; readonly part: string; readonly node: string }
  | { readonly kind: "unknownPart"; readonly part: string };

const round = (v: number) => Math.round(v * 100) / 100;

/** A scene point (units) in mm, rounded to 0.01 mm. */
export const toMm = (p: { readonly x: number; readonly y: number; readonly z: number }): Vec3 => [
  round(p.x / UNITS_PER_MM),
  round(p.y / UNITS_PER_MM),
  round(p.z / UNITS_PER_MM),
];

/** A point in mm as scene units. */
export const toUnits = (mm: Vec3): Vec3 => [mm[0] * UNITS_PER_MM, mm[1] * UNITS_PER_MM, mm[2] * UNITS_PER_MM];

/** Lift a picked point off its surface along the normal by `offset` mm (0: on the surface). */
export function lift(at: Vec3, normal: Vec3 | null, offset: number): Vec3 {
  if (!normal || !offset) return at;
  return [round(at[0] + normal[0] * offset), round(at[1] + normal[1] * offset), round(at[2] + normal[2] * offset)];
}

/** The SHA-256 of some bytes, as lowercase hex. */
export async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

const isVec3 = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n));

const isAnchor = (v: unknown): v is CalibratedAnchor => {
  if (typeof v !== "object" || v === null) return false;
  const a = v as Record<string, unknown>;
  return (
    typeof a["part"] === "string" &&
    isVec3(a["at"]) &&
    (a["normal"] === null || isVec3(a["normal"])) &&
    typeof a["node"] === "string"
  );
};

/** A calibration file read back, or null when it is not one. */
export function parseCalibration(text: string): CalibrationFile | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const f = raw as Record<string, unknown>;
  // "embedded-ia-anchors": files exported before the rename (Etapa 13.1).
  if ((f["format"] !== "firmlab-anchors" && f["format"] !== "embedded-ia-anchors") || f["version"] !== 1) return null;
  if (typeof f["boardId"] !== "string" || typeof f["model"] !== "string") return null;
  if (!(f["modelSha256"] === null || typeof f["modelSha256"] === "string")) return null;
  const anchors = f["anchors"];
  if (!Array.isArray(anchors) || !anchors.every(isAnchor)) return null;
  return {
    format: "firmlab-anchors",
    version: 1,
    boardId: f["boardId"],
    model: f["model"],
    modelSha256: f["modelSha256"],
    anchors,
  };
}

/**
 * What a file disagrees with on the board shown now: another board, another model (its hash
 * changed, so the points may sit on moved parts), nodes the model no longer has, unknown parts.
 */
export function checkCalibration(
  file: CalibrationFile,
  now: {
    readonly boardId: string;
    readonly modelSha256: string | null;
    readonly parts: readonly string[];
    readonly hasNode: (name: string) => boolean;
  },
): CalibrationWarning[] {
  const warnings: CalibrationWarning[] = [];
  if (file.boardId !== now.boardId) warnings.push({ kind: "otherBoard", boardId: file.boardId });
  if (file.modelSha256 !== now.modelSha256) warnings.push({ kind: "modelChanged" });
  for (const a of file.anchors) {
    if (!now.parts.includes(a.part)) warnings.push({ kind: "unknownPart", part: a.part });
    else if (a.node && !now.hasNode(a.node)) warnings.push({ kind: "missingNode", part: a.part, node: a.node });
  }
  return warnings;
}
