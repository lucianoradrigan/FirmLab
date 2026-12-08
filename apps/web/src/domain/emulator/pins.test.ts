import { describe, expect, it } from "vitest";
import { BOARD_ANALOG, BOARD_ENGINE, BOARD_INPUTS, brightness, comparePins, IN_BROWSER } from "./pins";

describe("emulated pins", () => {
  it("lights an LED by duty, level or colour", () => {
    expect(brightness({ kind: "pwm", hz: 5000, duty: 0.25 })).toBe(0.25);
    expect(brightness({ kind: "digital", level: 1 })).toBe(1);
    expect(brightness({ kind: "rgb", r: 0, g: 51, b: 0 })).toBe(0.2);
    expect(brightness({ kind: "analog", volts: 5 })).toBe(1);
  });

  it("orders GPIO numbers numerically, before port names", () => {
    expect(["48", "PA6", "4", "PA10", "PA5", "10"].sort(comparePins)).toEqual(["4", "10", "48", "PA5", "PA6", "PA10"]);
  });

  it("knows each board's button", () => {
    expect(BOARD_INPUTS["esp32-s3-devkitc1"]?.[0]).toMatchObject({ pin: "0", pressed: 0 });
    expect(BOARD_INPUTS["nucleo-g474re"]?.[0]).toMatchObject({ pin: "PC13", pressed: 1 });
    // The Uno's button is UNO-04's, from D2 to GND: pressed reads 0 over the pull-up.
    expect(BOARD_INPUTS["arduino-uno-r3"]?.[0]).toMatchObject({ pin: "PD2", pressed: 0, released: 1 });
  });

  it("runs the Uno in the browser, with a potentiometer on A0", () => {
    expect(IN_BROWSER.has("arduino-uno-r3")).toBe(true);
    expect(IN_BROWSER.has("nucleo-g474re")).toBe(false);
    expect(BOARD_ENGINE["arduino-uno-r3"]).toBe("avr8js");
    expect(BOARD_ANALOG["arduino-uno-r3"]?.[0]).toMatchObject({ pin: "PC0", max: 5 });
  });
});
