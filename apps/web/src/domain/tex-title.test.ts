import { describe, expect, it } from "vitest";
import { texTitle } from "@/domain/tex-title";

describe("texTitle", () => {
  it("shows the handbooks' TeX titles as text", () => {
    expect(texTitle("The 0-\\Omega resistor as a practical design tool")).toBe("The 0-Ω resistor as a practical design tool");
    expect(texTitle("50 \\Omega is geometry + material + stackup")).toBe("50 Ω is geometry + material + stackup");
    expect(texTitle("Case 3 - I^2C works on the bench")).toBe("Case 3 - I²C works on the bench");
    expect(texTitle("Plain title")).toBe("Plain title");
  });
});
