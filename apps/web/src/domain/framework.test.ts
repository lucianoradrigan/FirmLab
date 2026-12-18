import { describe, expect, it } from "vitest";
import { getBoard } from "@/platform/board-registry";
import { VARIANTS } from "@/platform/variant-registry";
import type { Board } from "./board";
import { chosen, frameworkChoices, isRunnerVariant, lessonFramework, topicOf } from "./framework";

const board = (id: string): Board => {
  const b = getBoard(id);
  if (!b) throw new Error(id);
  return b;
};
const names = (lesson: string, track: Parameters<typeof frameworkChoices>[2], boardId: string) =>
  frameworkChoices(VARIANTS, lesson, track, board(boardId)).map((c) => `${c.framework}${c.native ? "*" : ""}:${c.variant.lab ?? ""}`);

describe("framework choices (Etapa 22)", () => {
  it("leave the Uno's labs alone: one framework, no selector", () => {
    expect(names("UNO-01", "arduino", "arduino-uno-r3")).toEqual([]);
    expect(names("UNO-05", "arduino", "arduino-uno-r3")).toEqual([]);
  });

  it("offer STM32duino next to the HAL lab on the NUCLEO", () => {
    expect(names("ST-26", "stm32", "nucleo-g474re")).toEqual(["stm32-arduino:STA-03", "stm32-hal*:ST-26"]);
    expect(names("ST-22", "stm32", "nucleo-g474re")).toEqual(["stm32-arduino:STA-02", "stm32-hal*:ST-22"]);
    expect(names("ST-25", "stm32", "nucleo-g474re")).toEqual(["stm32-arduino:STA-04", "stm32-hal*:ST-25"]);
  });

  it("know esp-labs lessons are Arduino-ESP32 and ESP-2x are ESP-IDF, and prefer a variant the runner builds", () => {
    expect(names("01", "intro", "esp32-s3-devkitc1")).toEqual(["esp32-arduino*:01", "esp32-idf:ESP-21"]);
    expect(names("02", "intro", "esp32-s3-devkitc1")).toEqual(["esp32-arduino*:02", "esp32-idf:ESP-21"]);
    expect(names("ESP-25", "idf", "esp32-s3-devkitc1")).toEqual(["esp32-arduino:ESPA-03", "esp32-idf*:ESP-25"]);
    expect(names("SEN-02", "sensors", "esp32-s3-devkitc1")).toEqual(["esp32-arduino:ESPA-04", "esp32-idf*:SEN-02"]);
    expect(names("IOT-02", "iot", "esp32-s3-devkitc1")).toEqual(["esp32-arduino:ESPA-05", "esp32-idf*:IOT-02"]);
  });

  it("never offer what does not exist (⚠️, ❌)", () => {
    // Deep sleep: only ESP-IDF has a lab on the DevKitC; the Arduino row is ⚠️.
    expect(names("IOT-07", "iot", "esp32-s3-devkitc1")).toEqual([]);
  });

  it("is quiet for a lesson outside the matrix", () => {
    expect(topicOf(VARIANTS, "S5")).toBeUndefined();
    expect(names("S5", "sound", "esp32-s3-devkitc1")).toEqual([]);
  });

  it("shows the saved framework when this board has it, else the lesson's own", () => {
    const choices = frameworkChoices(VARIANTS, "ST-26", "stm32", board("nucleo-g474re"));
    expect(chosen(choices, undefined)?.framework).toBe("stm32-hal");
    expect(chosen(choices, "stm32-arduino")?.variant.lab).toBe("STA-03");
    expect(chosen(choices, "esp32-arduino")?.framework).toBe("stm32-hal");
  });

  it("tells runner variants from lessons", () => {
    expect(isRunnerVariant("ESPA-01")).toBe(true);
    expect(isRunnerVariant("STA-04")).toBe(true);
    expect(isRunnerVariant("ESP-21")).toBe(false);
    expect(isRunnerVariant(undefined)).toBe(false);
    expect(lessonFramework(topicOf(VARIANTS, "RPI-21"), "RPI-21", "rpi", board("raspberry-pi-5"))).toBe("rpi-python");
  });
});
