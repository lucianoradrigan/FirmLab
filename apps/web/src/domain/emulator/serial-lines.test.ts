import { describe, expect, it } from "vitest";
import { splitSerial, toneOf } from "./serial-lines";

describe("splitSerial", () => {
  it("keeps the unfinished line for the next chunk", () => {
    const a = splitSerial("", "NUCLEO-G474RE re");
    expect(a).toEqual({ lines: [], pending: "NUCLEO-G474RE re" });
    const b = splitSerial(a.pending, "ady\r\nhola\r\nec");
    expect(b).toEqual({ lines: ["NUCLEO-G474RE ready", "hola"], pending: "ec" });
  });

  it("keeps empty lines", () => {
    expect(splitSerial("", "\r\n\r\nx\n").lines).toEqual(["", "", "x"]);
  });

  it("flushes a very long line without an ending", () => {
    const long = "0123456789".repeat(20);
    expect(splitSerial("", long)).toEqual({ lines: [long], pending: "" });
  });
});

describe("toneOf", () => {
  it.each([
    ["E (126) octal_psram: PSRAM chip is not connected", "error"],
    ["W (10) wifi: no ssid", "warn"],
    ["[  1938][I][esp32-hal-ledc.c:295] ledcAttachChannel(): LEDC attached", "info"],
    ["[  1938][E][main.cpp:10] setup(): boom", "error"],
    ["E cpu_start: Failed to init external RAM; continuing without it.", "error"],
    ["Error_Handler", "error"],
    ["Guru Meditation Error: Core  1 panic'ed (LoadProhibited)", "error"],
    ["Now: mode=fade level=255 blink=500ms", "plain"],
  ] as const)("%s → %s", (line, tone) => {
    expect(toneOf(line)).toBe(tone);
  });
});
