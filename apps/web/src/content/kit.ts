import type { LessonKit } from "@/domain/kit";
import type { PartName } from "@/ui/parts/registry";

// The parts on the bench beyond the board and its USB-C cable, and what each lesson needs from
// them (from the lessons' wiring and steps). The kit finder on the labs map reads both; each
// part's name lives in the "home" catalogue (kit.items.<id>), and the content test checks every
// open lesson is listed here.

export const KIT_ITEMS = [
  { id: "led", part: "led" },
  { id: "tft", part: "tft" },
  { id: "button", part: "button" },
  { id: "rc522", part: "reader" },
  { id: "tags", part: "cards" },
  { id: "wifi", part: "router" },
  { id: "phone", part: "phone-ble" },
  { id: "ky037", part: "sensor" },
  { id: "inmp441", part: "mic" },
  { id: "amp", part: "speaker" },
  { id: "keyboard", part: "keyboard" },
  { id: "pot", part: "knob" },
  { id: "mcp3008", part: "module" },
  { id: "uart", part: "cable" },
  // Etapa 16.4–16.5: the block library's parts, and the boards of the sensor network.
  { id: "bme688", part: "sensor" },
  { id: "bmi270", part: "sensor" },
  { id: "bmm350", part: "radar" },
  { id: "fxl6408", part: "module" },
  { id: "microsd", part: "memory" },
  { id: "pi", part: "router" },
  { id: "esp32", part: "devkit" },
  // Etapa 23.6: the parts of the project labs.
  { id: "servo", part: "module" },
  { id: "hcsr04", part: "radar" },
  { id: "ws2812", part: "rgb-led" },
  { id: "keypad", part: "keyboard" },
  { id: "buzzer", part: "speaker" },
  { id: "relay", part: "module" },
  { id: "ldr", part: "sensor" },
  { id: "reed", part: "button" },
  { id: "supply5v", part: "cable" },
  // Línea T, T2c: the systems labs.
  { id: "lipo", part: "module" },
  { id: "motordriver", part: "module" },
  { id: "encodermotor", part: "knob" },
  { id: "nema17", part: "module" },
  { id: "mosfet", part: "module" },
  { id: "solenoid", part: "module" },
  { id: "linear", part: "module" },
  { id: "heater", part: "sensor" },
  { id: "motorsupply", part: "cable" },
  // T2d
  { id: "brushless", part: "module" },
  { id: "pca9685", part: "module" },
  { id: "servos4", part: "module" },
  { id: "chassis", part: "module" },
  { id: "leadscrew", part: "module" },
  { id: "as5600", part: "sensor" },
  { id: "smartservo", part: "module" },
] as const satisfies readonly { id: string; part: PartName }[];

export type KitItemId = (typeof KIT_ITEMS)[number]["id"];

const SCREEN = ["tft"] as const;
const READER = [SCREEN, ["rc522"], ["tags"]] as const;
const MIC = ["ky037", "inmp441"] as const;

export const LESSON_KIT: Readonly<Record<string, LessonKit<KitItemId>>> = {
  "00": { need: [] },
  "01": { need: [] },
  "02": { need: [["led"]] },
  "03": { need: [SCREEN] },
  "03b": { need: [SCREEN], optional: ["button"] },
  W1: { need: [SCREEN, ["wifi"]], optional: ["button"] },
  W2: { need: [SCREEN, ["wifi"], ["phone"]], optional: ["button"] },
  W3: { need: [SCREEN, ["wifi"]], optional: ["button"] },
  R1: { need: [SCREEN, ["rc522"]], optional: ["tags"] },
  R2: { need: READER },
  R3: { need: READER },
  R4: { need: READER },
  R5: { need: READER },
  R6: { need: READER },
  R7: { need: [...READER, ["wifi"]] },
  R8: { need: [...READER, ["wifi"]] },
  B1: { need: [SCREEN, ["phone"]], optional: ["button"] },
  B2: { need: [SCREEN, ["phone"]], optional: ["button"] },
  B3: { need: [SCREEN, ["phone"]], optional: ["button"] },
  B4: { need: [SCREEN, ["phone"]], optional: ["button"] },
  B5: { need: [SCREEN, ["phone"]], optional: ["button"] },
  B6: { need: [SCREEN, ["phone"]], optional: ["button"] },
  B7: { need: [SCREEN], optional: ["button", "phone"] },
  B8: { need: [SCREEN, ["keyboard"]], optional: ["button"] },
  S1: { need: [SCREEN, MIC] },
  S2: { need: [SCREEN, MIC], optional: ["amp", "led"] },
  S3: { need: [SCREEN, MIC], optional: ["amp", "led"] },
  S4: { need: [SCREEN, MIC], optional: ["amp", "wifi"] },
  S5: { need: [SCREEN, MIC], optional: ["amp"] },
  S6: { need: [SCREEN, MIC], optional: ["amp", "led"] },
  S7: { need: [SCREEN, ["amp"]] },
  S8: { need: [SCREEN, ["inmp441"], ["amp"]] },
  // The scope ST-21 measures with is lab equipment, not a kit part.
  "ST-21": { need: [], optional: ["led"] },
  "ST-22": { need: [["pot"]] },
  // ST-23 samples any 0–3.3 V source; ST-24's output goes to the scope (lab equipment).
  "ST-23": { need: [], optional: ["pot"] },
  "ST-24": { need: [] },
  // A BME688 breakout is not a kit part: the emulator's virtual sensor stands in for it.
  "ST-25": { need: [] },
  "ST-26": { need: [] },
  // The ESP-IDF track: a DMM, scope or logic analyser is lab equipment, not a kit part.
  "ESP-21": { need: [["button"], ["led"]] },
  "ESP-22": { need: [], optional: ["pot"] },
  "ESP-23": { need: [["mcp3008"], ["pot"]] },
  "ESP-24": { need: [] },
  "ESP-25": { need: [["uart"]] },
  "ESP-26": { need: [] },
  "FOC-01": { need: [] },
  // The Raspberry Pi track: the Pi itself is the board; analysers, displays and the AI HAT are
  // lab equipment, not kit parts.
  "RPI-21": { need: [["led"]] },
  "RPI-22": { need: [["mcp3008"], ["pot"]] },
  "RPI-23": { need: [] },
  "RPI-24": { need: [] },
  "RPI-25": { need: [] },
  "RPI-26": { need: [] },
  "RPI-27": { need: [] },
  "RPI-28": { need: [] },
  "RPI-GW": { need: [] },
  // Arduino Uno: the LED L is on the board; the emulator stands in for the parts.
  "UNO-01": { need: [] },
  "UNO-02": { need: [] },
  "UNO-03": { need: [["led"]] },
  "UNO-04": { need: [["button"]] },
  "UNO-05": { need: [["pot"]] },
  "OBJ-01": { need: [["hcsr04"], ["servo"], ["supply5v"]] },
  "OBJ-02": { need: [["hcsr04"], ["servo"], ["supply5v"]] },
  "OBJ-03": { need: [["ws2812"], ["ldr"], ["supply5v"]] },
  "OBJ-04": { need: [["keypad"], ["buzzer"], ["servo"], ["supply5v"]] },
  "OBJ-05": { need: [["ldr"], ["servo"], ["supply5v"]] },
  "OBJ-06": { need: [["reed", "button"], ["buzzer"], ["relay"]] },
  "SYS-01": { need: [["lipo"], ["motordriver"]] },
  "SYS-02": { need: [["encodermotor"], ["motordriver"], ["motorsupply"]] },
  "SYS-03": { need: [["nema17"], ["motorsupply"]] },
  "SYS-04": { need: [["mosfet"], ["solenoid"], ["motorsupply"]] },
  "SYS-05": { need: [["linear"], ["motordriver"], ["motorsupply"]] },
  "SYS-06": { need: [["heater"], ["mosfet"], ["motorsupply"]] },
  "SYS-07": { need: [["brushless"], ["lipo"]] },
  "SYS-08": { need: [["pca9685"], ["servos4"], ["supply5v"]] },
  "SYS-09": { need: [["chassis"], ["motordriver"], ["motorsupply"]] },
  "SYS-10": { need: [["leadscrew"], ["nema17"], ["motorsupply"]] },
  "SYS-11": { need: [["as5600"]] },
  "SYS-12": { need: [["smartservo"], ["motorsupply"]] },
  "SEN-01": { need: [] },
  "SEN-02": { need: [["bme688"]] },
  "SEN-03": { need: [["bmi270"]] },
  "SEN-04": { need: [["bmm350"]] },
  "SEN-05": { need: [["fxl6408"]] },
  "SEN-06": { need: [["microsd"]] },
  "IOT-01": { need: [["wifi"]] },
  "IOT-02": { need: [["wifi"],  ["pi"]] },
  "IOT-03": { need: [] },
  "IOT-04": { need: [["wifi"],  ["pi"]] },
  "IOT-05": { need: [["pi"]] },
  "IOT-06": { need: [["wifi"],  ["pi"]] },
  "IOT-07": { need: [["wifi"]] },
  "IOT-08": { need: [["wifi"],  ["pi"],  ["esp32"]] },
  "IOT-09": { need: [["esp32"]] },
  "RPI-BME": { need: [["bme688"]] },
};

const NOTHING: LessonKit<KitItemId> = { need: [] };

/** A lesson's kit; a lesson missing from the list needs only the board. */
export const lessonKit = (id: string): LessonKit<KitItemId> => LESSON_KIT[id] ?? NOTHING;
