// Etapa 19.4: a physical finish for the boards drawn in code (ESP32-S3 DevKitC-1, NUCLEO-G474RE),
// so they read like the four boards whose models come from files. The values are the 3D models'
// material library (glTF metallic-roughness): a solder mask with a light clear coat, ENIG pads,
// metals at 0.5–0.6 (the viewer has no environment map by default, and a fully metallic surface
// with nothing to reflect renders almost black), matte plastics. Colours stay design tokens: the
// caller passes them, so the board's own colour still follows the theme. Ink outlines
// (Stage3d.outline) do not depend on the material.
import type * as Three from "three";
import type { ThreeModule } from "./stage3d";

export interface Finish {
  readonly metalness: number;
  readonly roughness: number;
  readonly clearcoat?: number;
  readonly clearcoatRoughness?: number;
}

export const FINISH = {
  /** Solder mask: the board's colour, a clear coat. */
  mask: { metalness: 0, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.3 },
  /** The board's edge, the fibreglass core. */
  edge: { metalness: 0, roughness: 0.7 },
  /** A soldered module's own board (the WROOM): its colour, no coat. */
  module: { metalness: 0, roughness: 0.45 },
  /** Gold contacts: pins, antenna copper. */
  gold: { metalness: 0.6, roughness: 0.3 },
  /** Chip packages. */
  epoxy: { metalness: 0, roughness: 0.52 },
  /** A chip package with its printed marking. */
  epoxyPrinted: { metalness: 0, roughness: 0.5 },
  /** Shields, USB shells, switch frames. */
  metal: { metalness: 0.55, roughness: 0.34 },
  /** A shield with its printed label. */
  metalPrinted: { metalness: 0.5, roughness: 0.38 },
  /** Tin: solder joints, leads, crystal cans. */
  metalLight: { metalness: 0.5, roughness: 0.3 },
  /** Connector bodies, header spacers, button caps. */
  plastic: { metalness: 0, roughness: 0.62 },
  /** Openings: a socket's holes, a USB mouth. */
  hole: { metalness: 0, roughness: 0.9 },
  /** Ceramic passives. */
  ceramic: { metalness: 0, roughness: 0.5 },
  /** An LED's lens. */
  led: { metalness: 0, roughness: 0.25 },
} as const satisfies Record<string, Finish>;

export type FinishKind = keyof typeof FINISH;

/** A material of the given finish in one of the design's colours (a resolved CSS colour string). */
export function finish(
  T: ThreeModule,
  kind: FinishKind,
  color: string,
  extra: Three.MeshPhysicalMaterialParameters = {},
): Three.MeshPhysicalMaterial {
  const f: Finish = FINISH[kind];
  return new T.MeshPhysicalMaterial({
    color: new T.Color(color),
    metalness: f.metalness,
    roughness: f.roughness,
    clearcoat: f.clearcoat ?? 0,
    clearcoatRoughness: f.clearcoatRoughness ?? 0,
    ...extra,
  });
}
