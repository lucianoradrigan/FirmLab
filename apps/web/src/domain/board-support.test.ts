import { describe, expect, it } from "vitest";
import { defaultBoard, getBoard } from "@/platform/board-registry";
import type { Board } from "./board";
import { reaches, supportLevel } from "./board-support";

const withSimulation = (simulation: Board["simulation"]): Board => ({ ...defaultBoard, simulation });

describe("supportLevel", () => {
  it("rates the shipped boards: both run real firmware in an emulator", () => {
    expect(supportLevel(defaultBoard)).toBe("emulated");
    const nucleo = getBoard("nucleo-g474re");
    expect(nucleo && supportLevel(nucleo)).toBe("emulated");
  });

  it("needs the level below and a tested peripheral", () => {
    expect(supportLevel(withSimulation({ behavioral: false }))).toBe("catalog");
    expect(supportLevel(withSimulation({ behavioral: true }))).toBe("simulated");
    const untested = { engine: "renode", peripherals: { gpio: "partial" as const } };
    expect(supportLevel(withSimulation({ behavioral: true, emulator: untested }))).toBe("simulated");
    // An emulator without the simulators below it does not skip a level.
    const tested = { engine: "renode", peripherals: { gpio: "ok" as const } };
    expect(supportLevel(withSimulation({ behavioral: false, emulator: tested }))).toBe("catalog");
  });

  it("reaches every level up to its own", () => {
    const board = withSimulation({ behavioral: true });
    expect([reaches(board, "catalog"), reaches(board, "simulated"), reaches(board, "emulated")]).toEqual([
      true,
      true,
      false,
    ]);
  });
});
