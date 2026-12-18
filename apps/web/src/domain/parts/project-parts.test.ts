import { describe, expect, it } from "vitest";
import { EXAMPLES } from "@/domain/codegen/examples";
import { generateProject } from "@/domain/codegen/generate";
import type { Part, ProjectState } from "@/domain/integration";
import { checkWiring, severityOf, type WiringWarning } from "@/domain/project-wiring";
import { buildNetlist } from "@/domain/schematic/netlist";
import { catalog } from "@/platform/module-registry";

// Etapa 23.4: the parts of Etapa 23 in a project: the wiring checks, the schematic and the code.

const on = (board: string, parts: Part[]): ProjectState => ({ boards: [board], links: [], increments: [], parts });
const kinds = (s: ProjectState) => checkWiring(s, catalog).map((w) => [w.kind, severityOf(w)] as const);
const find = (s: ProjectState, kind: WiringWarning["kind"]) => checkWiring(s, catalog).find((w) => w.kind === kind);

const sonar = (options?: Part["options"]): Part => ({ id: "s", module: "hc-sr04", board: "esp32-s3-devkitc1", pins: { TRIG: "5", ECHO: "6" }, ...(options ? { options } : {}) });
const servo = (options?: Part["options"]): Part => ({ id: "v", module: "servo", board: "esp32-s3-devkitc1", pins: { SIGNAL: "18" }, ...(options ? { options } : {}) });
const strip = (board: string, din: string, options?: Part["options"]): Part => ({ id: "t", module: "ws2812b-strip", board, pins: { DIN: din }, ...(options ? { options } : {}) });

describe("parts in a project (Etapa 23.4)", () => {
  it("an HC-SR04 at 5 V on a 3.3 V board without a divider is an error; with one, it is not", () => {
    expect(kinds(on("esp32-s3-devkitc1", [sonar()]))).toContainEqual(["overVoltage", "error"]);
    expect(find(on("esp32-s3-devkitc1", [sonar({ divider: true })]), "overVoltage")).toBeUndefined();
    // On the Uno (5 V logic) there is nothing to divide.
    expect(find(on("arduino-uno-r3", [{ id: "s", module: "hc-sr04", board: "arduino-uno-r3", pins: { TRIG: "PB4", ECHO: "PB3" } }]), "overVoltage")).toBeUndefined();
  });

  it("a servo or a motor fed from a pin is an error, from the board's 5 V a warning, from its own supply nothing", () => {
    expect(kinds(on("esp32-s3-devkitc1", [servo({ power: "pin" })]))).toContainEqual(["pinPower", "error"]);
    expect(kinds(on("esp32-s3-devkitc1", [servo({ power: "board" })]))).toContainEqual(["boardPower", "warn"]);
    const own = kinds(on("esp32-s3-devkitc1", [servo()]));
    expect(own.map(([k]) => k)).not.toContain("pinPower");
    // Its own supply: the servo's 4.8 V minimum says nothing about the board's 3.3 V logic.
    expect(own.map(([k]) => k)).not.toContain("supplyLow");
    const motor: Part = { id: "m", module: "dc-motor", board: "esp32-s3-devkitc1", pins: { AIN1: "10", AIN2: "11", PWMA: "12", STBY: "13" }, options: { power: "pin" } };
    expect(kinds(on("esp32-s3-devkitc1", [motor]))).toContainEqual(["pinPower", "error"]);
  });

  it("a strip's current: LEDs × 60 mA, an error from the board, a figure to size its own supply", () => {
    const own = find(on("esp32-s3-devkitc1", [strip("esp32-s3-devkitc1", "15", { leds: 30, levelShifter: true })]), "stripCurrent");
    expect(own).toMatchObject({ ma: 1800, leds: 30, fromBoard: false });
    expect(own && severityOf(own)).toBe("check");
    const board = find(on("esp32-s3-devkitc1", [strip("esp32-s3-devkitc1", "15", { power: "board", levelShifter: true })]), "stripCurrent");
    expect(board).toMatchObject({ ma: 480, fromBoard: true });
    expect(board && severityOf(board)).toBe("error");
  });

  it("a strip's data from a 3.3 V board is at the limit (0.7 × 5 V = 3.5 V) unless a level shifter is there", () => {
    expect(find(on("nucleo-g474re", [strip("nucleo-g474re", "PB10")]), "logicLow")).toMatchObject({ need: 3.5, logic: 3.3 });
    expect(find(on("nucleo-g474re", [strip("nucleo-g474re", "PB10", { levelShifter: true })]), "logicLow")).toBeUndefined();
    expect(find(on("arduino-uno-r3", [strip("arduino-uno-r3", "PD6")]), "logicLow")).toBeUndefined();
  });

  it("the schematic draws the echo's divider (suggested until the project has it) and the loads' own supply", () => {
    const names = { boardName: (id: string) => id, partName: (m: string) => m };
    const without = buildNetlist(on("esp32-s3-devkitc1", [sonar(), servo()]), catalog, names);
    const divider = without.components.filter((c) => c.note?.startsWith("divider-suggested:"));
    expect(divider.map((c) => c.value).sort()).toEqual(["1k", "2k"]);
    expect(without.notes).toContain("divider-suggested:s");
    const chosen = buildNetlist(on("esp32-s3-devkitc1", [sonar({ divider: true })]), catalog, names);
    expect(chosen.components.filter((c) => c.note === "divider-out:s")).toHaveLength(2);
    expect(chosen.notes).not.toContain("divider-suggested:s");
    // The HC-SR04 from the board's 5 V; the servo from an external 5 V, ground in common.
    const vccOf = (part: string) => without.components.find((c) => c.part === part)?.pins.find((p) => p.num === "VCC")?.net ?? "";
    expect(vccOf("s")).toMatch(/\+5V$/);
    expect(vccOf("v")).toMatch(/EXT_5V$/);
  });

  it("writes each part's own code in every family", async () => {
    const { loadSources } = await import("@/platform/codegen-sources");
    const src = await loadSources();
    const gen = (key: string) => {
      const ex = EXAMPLES[key];
      if (!ex) throw new Error(key);
      const r = generateProject(ex.state, catalog, src, { name: ex.name, moduleText: (m) => m.name, ...(ex.frameworks ? { frameworks: ex.frameworks } : {}) });
      if (!r.ok) throw new Error(r.errors.join());
      return Object.values(r.boards[0]?.files ?? {}).join("\n");
    };
    const uno = gen("piezas-uno");
    for (const s of ["servo_hold(", "hcsr04_cm(", "ws2812b_strip_show()", "tone(", "PORTD", "AIN1"]) expect(uno, s).toContain(s);
    expect(gen("piezas-esp32-arduino")).toContain("rmtWrite(");
    expect(gen("piezas-nucleo-arduino")).toContain("DWT->CYCCNT");
    const idf = gen("piezas-esp32");
    for (const s of ["servo_hold(", "ledc_set_freq(", "esp_timer_get_time()", "keypad_scan("]) expect(idf, s).toContain(s);
    expect(gen("piezas-nucleo")).toContain("HAL_TIM_PWM_Start(&htim3, TIM_CHANNEL_1);   /* PWMA en PA6");
    const py = gen("piezas-pi");
    for (const s of ["AngularServo(", "TonalBuzzer(", "DistanceSensor(", "keypad_scan("]) expect(py, s).toContain(s);
  });
});
