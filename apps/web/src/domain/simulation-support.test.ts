import { describe, expect, it } from "vitest";
import { getBoard } from "@/platform/board-registry";
import { MCUS } from "@/platform/mcu-registry";
import { PI_PERIPHERALS } from "@/features/emulator/pi/pi-engine";
import { ENGINES, simulationSupport } from "./simulation-support";

const of = (id: string) => {
  const b = getBoard(id);
  if (!b) throw new Error(id);
  return simulationSupport({ mcu: b.mcu, emulator: b.simulation.emulator }, MCUS);
};

describe("where a board runs", () => {
  it("reads the course boards' own tests", () => {
    const uno = of("arduino-uno-r3");
    expect(uno).toMatchObject({ source: "board", engine: "avr8js", runs: "browser", mismatch: false });
    expect(uno.ok).toContain("twi");
    // Línea P, P3: SPI as a master (sim-core/src/parts/catalog-show.test.ts); EEPROM is still missing.
    expect(uno.partial).toContain("spi");
    expect(uno.missing).toContain("eeprom");
    expect(of("esp32-s3-devkitc1")).toMatchObject({ source: "board", engine: "qemu-esp32s3", runs: "server" });
    // Since Etapa 27 QEMU and Renode have both buses (T0.6: the packs still said they did not).
    for (const id of ["esp32-s3-devkitc1", "nucleo-g474re"]) expect(of(id).ok, id).toEqual(expect.arrayContaining(["i2c", "spi"]));
    // C3.1: the ADC has single reads (packs/emulators/qemu-esp32s3/edu/0003); the radio is still missing.
    expect(of("esp32-s3-devkitc1").partial).toContain("adc");
    expect(of("esp32-s3-devkitc1").missing).toEqual(expect.arrayContaining(["wifi", "ble"]));
    expect(of("nucleo-g474re")).toMatchObject({ source: "board", name: "Renode" });
  });

  it("runs both Raspberry Pis' Python in the browser (Etapa 14.3)", () => {
    for (const id of ["raspberry-pi-5", "raspberry-pi-zero-2w"]) {
      const pi = of(id);
      expect(pi).toMatchObject({ source: "board", engine: "python-mock", name: "Python (Pyodide)", runs: "browser", mismatch: false });
      expect(pi.ok).toContain("gpio");
      expect(pi.partial).toEqual(expect.arrayContaining(["i2c", "spi", "pwm", "uart"]));
      expect(pi.missing).toContain("1-wire");
      // What the worker announces is what the pack declares.
      expect(getBoard(id)?.simulation.emulator?.peripherals).toEqual(PI_PERIPHERALS);
    }
  });

  it("offers a new board its chip's engine, and catches the wrong one", () => {
    expect(simulationSupport({ mcu: "atmega328p" }, MCUS)).toMatchObject({ source: "chip", engine: "avr8js", ok: [] });
    expect(simulationSupport({ mcu: "atmega328p", emulator: { engine: "avr8js", peripherals: { gpio: "missing" } } }, MCUS).source).toBe("chip");
    expect(simulationSupport({ mcu: "stm32g474", emulator: { engine: "avr8js", peripherals: {} } }, MCUS).mismatch).toBe(true);
  });

  it("knows every engine an MCU pack names", () => {
    for (const mcu of MCUS.values()) if (mcu.emulator) expect(ENGINES, mcu.id).toHaveProperty([mcu.emulator.engine]);
  });
});
