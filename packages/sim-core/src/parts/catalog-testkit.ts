// Línea P, P3: a catalogue part's Uno program (fixtures/parts/<id>.hex) in avr8js with the device its
// sheet names beside it, as its page runs them. Only for the tests.
import { readFileSync } from "node:fs";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import { createDevice, type DeviceModel, type DeviceState } from "./devices.ts";

interface Run {
  device: string;
  pins?: Record<string, string>;
  options?: Record<string, number>;
}
const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");
const PINS = JSON.parse(read("../../../../packs/firmware/parts/pins.json")) as Record<string, Record<string, Record<string, string>>>;

export function bootPart(id: string, input: Record<string, number> = {}, options: Record<string, number> = {}) {
  const run = (JSON.parse(read(`../../../../packs/components/${id}/module.json`)) as { simulation: { run?: Run } }).simulation.run;
  if (!run) throw new Error(`${id}: its sheet names no device`);
  const serial: number[] = [];
  const machine = new AvrMachine(parseIntelHex(read(`../../fixtures/parts/${id}.hex`)), { serial: (b) => serial.push(b), pin: () => {} });
  const own = PINS["arduino-uno-r3"]?.[id] ?? {};
  const named = Object.fromEntries(Object.entries(run.pins ?? {}).map(([pin, signal]) => [pin, own[signal] ?? ""]));
  const dev = createDevice(run.device as DeviceModel, { ...own, ...named }, machine.pinIo(), { ...run.options, ...options });
  if (!dev) throw new Error(`${run.device}: no device`);
  dev.input(input);
  let state: DeviceState = {};
  const text = () => String.fromCharCode(...serial);
  const lines = () => text().split("\r\n").slice(0, -1).filter(Boolean);
  return {
    dev,
    machine,
    text,
    lines,
    /** The last whole line. */
    last: () => lines().at(-1) ?? "",
    state: () => state,
    /** Runs `ms`, polling as the engine does (every 10 ms). */
    run(ms: number): DeviceState {
      for (let t = 0; t < ms; t += 10) {
        machine.run((CLOCK_HZ / 1000) * Math.min(10, ms - t));
        state = dev.poll() ?? state;
      }
      return state;
    },
  };
}
