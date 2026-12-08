import { describe, expect, it } from "vitest";
import { memorySize } from "./memory-size";

describe("memorySize", () => {
  it("keeps a microcontroller's RAM in KB", () => {
    expect(memorySize(512)).toEqual({ unit: "kb", value: 512 });
    expect(memorySize(128)).toEqual({ unit: "kb", value: 128 });
  });
  it("shows a SoC's RAM in MB or GB", () => {
    expect(memorySize(524288)).toEqual({ unit: "mb", value: 512 });
    expect(memorySize(1048576)).toEqual({ unit: "gb", value: 1 });
    expect(memorySize(8 * 1048576)).toEqual({ unit: "gb", value: 8 });
  });
  it("falls back to KB when the size is not a whole MB", () => {
    expect(memorySize(1500)).toEqual({ unit: "kb", value: 1500 });
  });
});
