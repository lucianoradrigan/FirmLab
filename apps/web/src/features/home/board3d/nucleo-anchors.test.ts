import { describe, expect, it } from "vitest";
import { BOARDS } from "@/platform/board-registry";
import { BUTTONS_X, LD2_X, MCU_X } from "./nucleo-scene";

// Etapa 14.7: the NUCLEO-G474RE's parts where UM2505 draws them (MB1367 rev. D top layout,
// figure 4, and the mechanical drawing, figure 6): x in mm from the board's centre, negative
// towards the ST-LINK end.
const UM2505_MM = { "user-button": -12, "user-led": -11, mcu: 17 } as const;

describe("the NUCLEO-G474RE's callout anchors (Etapa 14.7)", () => {
  const board = BOARDS.get("nucleo-g474re");
  const anchorX = (id: string) => board?.parts.find((p) => p.id === id)?.anchor?.[0];

  it("puts B1/B2, LD2 and the MCU where UM2505 draws them", () => {
    for (const [id, mm] of Object.entries(UM2505_MM)) expect(anchorX(id)).toBe(mm);
  });

  it("matches the drawn model, so each callout points at its part", () => {
    expect(BUTTONS_X * 10).toBeCloseTo(UM2505_MM["user-button"]);
    expect(LD2_X * 10).toBeCloseTo(UM2505_MM["user-led"]);
    expect(MCU_X * 10).toBeCloseTo(UM2505_MM.mcu);
  });
});
