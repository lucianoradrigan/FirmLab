import { describe, expect, it } from "vitest";
import { FINISH } from "./finish";

// The 3D models' material library (Etapa 19): the drawn boards must match the boards from files.
describe("the drawn boards' finish", () => {
  it("uses the library's mask, pad, epoxy, metal and plastic values", () => {
    expect(FINISH.mask).toEqual({ metalness: 0, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.3 });
    expect(FINISH.gold).toEqual({ metalness: 0.6, roughness: 0.3 });
    expect(FINISH.epoxy).toEqual({ metalness: 0, roughness: 0.52 });
    expect(FINISH.metal).toEqual({ metalness: 0.55, roughness: 0.34 });
    expect(FINISH.metalLight).toEqual({ metalness: 0.5, roughness: 0.3 });
    expect(FINISH.plastic).toEqual({ metalness: 0, roughness: 0.62 });
  });

  it("keeps metals below 1, which render black without an environment map", () => {
    for (const f of Object.values(FINISH)) expect(f.metalness).toBeLessThanOrEqual(0.6);
  });
});
