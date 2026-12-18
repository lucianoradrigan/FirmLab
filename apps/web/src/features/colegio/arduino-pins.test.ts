import { describe, expect, it } from "vitest";
import { arduinoPin } from "./arduino-pins";

describe("the Uno's pins as printed on the board", () => {
  it("names each port pin as Arduino does", () => {
    expect(["PD2", "PD7", "PB0", "PB1", "PB5", "PC0", "PC3"].map(arduinoPin)).toEqual(["2", "7", "8", "9", "13", "A0", "A3"]);
    expect(arduinoPin("GPIO18")).toBe("GPIO18");
  });
});
