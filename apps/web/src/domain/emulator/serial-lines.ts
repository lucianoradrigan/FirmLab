import type { Tone } from "@/ui/terminal/terminal-log";

// The emulator sends serial output in chunks that cut lines anywhere; the monitor shows whole
// lines, as a terminal would, coloured by the log level the firmware printed.

/** A line longer than this is shown even without its line ending (a progress bar, a binary dump). */
const MAX_PENDING = 160;

export interface SplitResult {
  readonly lines: readonly string[];
  readonly pending: string;
}

/** Appends a chunk to what was pending and returns the complete lines, without their endings. */
export function splitSerial(pending: string, chunk: string): SplitResult {
  const parts = (pending + chunk).split("\n");
  let rest = parts.pop() ?? "";
  const lines = parts.map((line) => line.replace(/\r$/, ""));
  if (rest.length >= MAX_PENDING) {
    lines.push(rest);
    rest = "";
  }
  return { lines, pending: rest };
}

// ESP-IDF ("E (123) tag:"), Arduino-ESP32 ("[  1909][E][file:line]") and HAL-style "Error_Handler".
const LEVEL = /^(?:([EWI]) \(\d+\)|\[\s*\d+\]\[([EWIDV])\]|([EWI]) [a-z_]+:)/;

/** The terminal colour of a firmware log line. */
export function toneOf(line: string): Tone {
  if (/Error_Handler|Guru Meditation|abort\(\)|panic/i.test(line)) return "error";
  const match = LEVEL.exec(line);
  const level = match?.[1] ?? match?.[2] ?? match?.[3];
  switch (level) {
    case "E":
      return "error";
    case "W":
      return "warn";
    case "I":
      return "info";
    default:
      return "plain";
  }
}
