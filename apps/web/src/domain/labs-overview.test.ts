import { describe, expect, it } from "vitest";
import { GUIDED_IDS } from "@/content/guided";
import { TRACKS } from "@/content/tracks";
import { BOARDS } from "@/platform/board-registry";
import { MCUS } from "@/platform/mcu-registry";
import { MODULES } from "@/platform/module-registry";
import { boardLabs, sensorsIn } from "./labs-overview";

const labs = boardLabs([...BOARDS.values()], TRACKS, GUIDED_IDS, MCUS);
const of = (id: string) => labs.find((l) => l.board.id === id);

describe("Labs at a glance, from the packs (Etapa 14.2)", () => {
  it("counts each board's labs and the ones written step by step", () => {
    expect(of("esp32-s3-devkitc1")).toMatchObject({ labs: 53, planned: 2 });
    expect(of("arduino-uno-r3")).toMatchObject({ labs: 17, guided: 13 });
    expect(of("nucleo-g474re")).toMatchObject({ labs: 6, guided: 1 });
    // Both Raspberry Pis share the Pi track (RPI-21 … RPI-28, the gateway and RPI-BME).
    expect(of("raspberry-pi-5")).toMatchObject({ labs: 10, guided: 3 });
    expect(of("raspberry-pi-zero-2w")?.labs).toBe(10);
  });

  it("says where each board simulates, through simulationSupport", () => {
    expect(of("arduino-uno-r3")?.sim).toMatchObject({ engine: "avr8js", source: "board", runs: "browser" });
    expect(of("arduino-uno-r3")?.sim.ok).toContain("twi");
    expect(of("nucleo-g474re")?.sim.engine).toBe("renode-stm32g474");
    expect(of("raspberry-pi-5")?.sim).toMatchObject({ engine: "python-mock", runs: "browser" });
  });

  it("lists the catalogue's sensors with the boards that can simulate each one", () => {
    const sensors = sensorsIn(MODULES.values(), labs);
    expect(sensors.every((s) => s.module.kind === "sensor")).toBe(true);
    const bme = sensors.find((s) => s.module.id === "bme280");
    expect(bme?.boards.map((b) => b.id)).toContain("nucleo-g474re");
  });

  it("counts a lab as guided only when its steps are written", () => {
    const fake = boardLabs([...BOARDS.values()], TRACKS, new Set(), MCUS);
    expect(fake.every((l) => l.guided === 0)).toBe(true);
  });
});
