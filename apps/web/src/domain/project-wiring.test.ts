import { describe, expect, it } from "vitest";
import en from "@/locales/en/integration.json";
import { catalog, MODULES } from "@/platform/module-registry";
import type { ProjectState } from "./integration";
import { checkWiring, describeProject, pinFits, pinMapCode, simulationOf } from "./project-wiring";

const UNO = "arduino-uno-r3";
const ESP = "esp32-s3-devkitc1";
const NUCLEO = "nucleo-g474re";
const PI = "raspberry-pi-5";
const board = (id: string) => {
  const b = catalog.board(id);
  if (!b) throw new Error(id);
  return b;
};
const state = (extra: Partial<ProjectState>): ProjectState => ({ boards: [UNO, PI], links: [], increments: [], ...extra });
const kinds = (s: ProjectState) => checkWiring(s, catalog).map((w) => w.kind);

describe("pins for a part's signals", () => {
  it("follow the MCU pack's pin functions", () => {
    const uno = board(UNO);
    const mcu = catalog.mcu(uno.mcu);
    expect(pinFits(uno, mcu, "PC0", "adc")).toBe("yes");
    expect(pinFits(uno, mcu, "PD2", "adc")).toBe("no");
    expect(pinFits(uno, mcu, "PC4", "i2c-sda")).toBe("yes");
    expect(pinFits(uno, mcu, "PB1", "pwm")).toBe("yes");
    expect(pinFits(uno, mcu, "PD4", "pwm")).toBe("no");
    expect(pinFits(uno, mcu, "GND", "gpio-in")).toBe("no");
  });

  it("take the ESP32-S3's GPIO matrix into account, but not for the ADC", () => {
    const esp = board(ESP);
    const mcu = catalog.mcu(esp.mcu);
    expect(pinFits(esp, mcu, "4", "i2c-sda")).toBe("yes");
    expect(pinFits(esp, mcu, "4", "adc")).toBe("yes");
    // GPIO21 has no ADC, but the pack's function list is not complete: unknown, not no.
    expect(pinFits(esp, mcu, "21", "adc")).toBe("unknown");
  });

  it("are 'unknown' when the pack's function list is not complete", () => {
    const nucleo = board(NUCLEO);
    expect(pinFits(nucleo, catalog.mcu(nucleo.mcu), "PB10", "spi-sck")).toBe("unknown");
  });
});

describe("the project's wiring", () => {
  it("passes a correct one", () => {
    const s = state({
      parts: [
        { id: "a", module: "potentiometer", board: UNO, pins: { WIPER: "PC0" } },
        { id: "b", module: "led", board: PI, pins: { ANODE: "GPIO17" } },
      ],
    });
    expect(checkWiring(s, catalog)).toEqual([]);
  });

  it("finds a pin used twice, a missing signal and a pin that cannot do it", () => {
    const s = state({
      parts: [
        { id: "a", module: "led", board: UNO, pins: { ANODE: "PD2" } },
        { id: "b", module: "button", board: UNO, pins: { OUT: "PD2" } },
        { id: "c", module: "potentiometer", board: UNO, pins: { WIPER: "PD3" } },
        { id: "d", module: "hc-sr04", board: UNO, pins: { TRIG: "PD4" } },
      ],
    });
    const w = checkWiring(s, catalog);
    expect(w).toContainEqual({ kind: "pinTaken", board: UNO, pin: "PD2", users: ["a", "b"] });
    expect(w).toContainEqual({ kind: "wrongPin", part: "c", signal: "WIPER", pin: "PD3", need: "adc" });
    expect(w).toContainEqual({ kind: "unwired", part: "d", signal: "ECHO" });
  });

  it("lets I²C parts share the bus but not an address", () => {
    const i2c = { SDA: "GPIO2", SCL: "GPIO3" };
    const ok = state({
      parts: [
        { id: "a", module: "mpu6050", board: PI, pins: i2c },
        { id: "b", module: "ssd1306", board: PI, pins: { SDA: "GPIO2", SCL: "GPIO3" } },
      ],
    });
    expect(kinds(ok)).not.toContain("pinTaken");
    expect(kinds(ok)).not.toContain("addressClash");
    const clash = state({
      parts: [
        { id: "a", module: "mpu6050", board: PI, pins: i2c },
        { id: "b", module: "bmi270", board: PI, pins: { SDx: "GPIO2", SCx: "GPIO3" } },
      ],
    });
    expect(checkWiring(clash, catalog)).toContainEqual({ kind: "addressClash", board: PI, address: 0x68, parts: ["a", "b"] });
    const moved = state({ parts: [{ id: "a", module: "mpu6050", board: PI, pins: i2c, address: 0x42 }] });
    expect(kinds(moved)).toContain("badAddress");
  });

  it("warns about 5 V on a 3.3 V board and between boards of different levels", () => {
    const s = state({
      parts: [{ id: "a", module: "hc-sr04", board: PI, pins: { TRIG: "GPIO23", ECHO: "GPIO24" } }],
      links: [{ from: UNO, to: PI, bus: "uart", wires: [{ from: "PD1", to: "GPIO15" }] }],
    });
    const w = checkWiring(s, catalog);
    expect(w).toContainEqual({ kind: "overVoltage", part: "a", volts: 5, logic: 3.3 });
    expect(w).toContainEqual({ kind: "supplyLow", part: "a", min: 5, logic: 3.3 });
    expect(w).toContainEqual({ kind: "levelShift", link: 0, from: 5, to: 3.3 });
    // Errors come first.
    expect(w[0]?.kind).toBe("overVoltage");
  });

  it("checks a link's wires against the boards' headers", () => {
    const s = state({ links: [{ from: UNO, to: PI, bus: "wifi-mqtt", wires: [{ from: "PD1", to: "GPIO99" }] }] });
    expect(checkWiring(s, catalog)).toEqual([{ kind: "wireNotAPin", link: 0, wire: 0, board: PI, pin: "GPIO99" }]);
  });
});

describe("what a project produces", () => {
  const s = state({
    boards: [UNO, ESP, NUCLEO, PI],
    parts: [
      { id: "a", module: "led", board: UNO, pins: { ANODE: "PB5" } },
      { id: "b", module: "potentiometer", board: UNO, pins: { WIPER: "PC0" } },
      { id: "c", module: "led", board: ESP, pins: { ANODE: "4" } },
      { id: "d", module: "led", board: NUCLEO, pins: { ANODE: "PA5" } },
      { id: "e", module: "bme280", board: PI, pins: { SDA: "GPIO2", SCL: "GPIO3" } },
      { id: "f", module: "led", board: UNO, pins: { ANODE: "PD3" } },
    ],
  });

  it("writes each board's pin map in its own language", () => {
    expect(pinMapCode(s, UNO, catalog)).toContain("#define LED_ANODE 13  // PB5");
    expect(pinMapCode(s, UNO, catalog)).toContain("#define POTENTIOMETER_WIPER A0");
    expect(pinMapCode(s, UNO, catalog)).toContain("#define LED_2_ANODE 3");
    expect(pinMapCode(s, ESP, catalog)).toContain("#define LED_ANODE 4  // GPIO4");
    expect(pinMapCode(s, NUCLEO, catalog)).toContain("#define LED_ANODE_PORT GPIOA");
    expect(pinMapCode(s, NUCLEO, catalog)).toContain("#define LED_ANODE_PIN 5U");
    expect(pinMapCode(s, PI, catalog)).toContain("BME280_SDA = 2  # GPIO2");
    expect(pinMapCode(s, PI, catalog)).toContain("BME280_ADDR = 0x76");
  });

  it("says which board and part the browser can simulate", () => {
    const sim = simulationOf(s, catalog);
    expect(sim.find((b) => b.board === UNO)).toEqual({
      board: UNO,
      engine: "avr8js",
      parts: [
        { part: "a", simulated: true },
        { part: "b", simulated: true },
        { part: "f", simulated: true },
      ],
    });
    // Etapa 14.3: the Pi runs its Python in the browser; the BME280 is only its identity there.
    expect(sim.find((b) => b.board === PI)).toEqual({ board: PI, engine: "python-mock", parts: [{ part: "e", simulated: false }] });
  });

  it("describes itself to the tutor in plain text", () => {
    const text = describeProject("Weather", s, catalog, []);
    expect(text).toContain('Project "Weather"');
    expect(text).toContain("Part bme280 (BME280 pressure, temperature and humidity) on Raspberry Pi 5: SDA=GPIO2, SCL=GPIO3, I2C 0x76.");
  });
});

describe("the parts catalogue", () => {
  it("has its English name and description in the interface catalogue, as in module.json", () => {
    const keys: Readonly<Record<string, { name: string; description: string }>> = en.catalog;
    for (const m of MODULES.values()) expect(keys[m.id], m.id).toEqual({ name: m.name, description: m.description });
  });
});
