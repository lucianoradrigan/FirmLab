// For the tests: a systems lab's real program (packages/sim-core/fixtures/uno, `make uno-fixtures`) with
// its plant, driven as the page drives them.
import { readFileSync } from "node:fs";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import { createDevice, type DeviceModel, type DeviceState } from "../parts/devices.ts";

const MS = CLOCK_HZ / 1000;
export function boot(lab: string, model: DeviceModel, pins: Record<string, string>, options: Record<string, number> = {}, folder: "uno" | "kits" = "uno") {
  const serial: number[] = [];
  const hex = readFileSync(new URL(`../../fixtures/${folder}/${lab}.hex`, import.meta.url), "utf8");
  const machine = new AvrMachine(parseIntelHex(hex), { serial: (b) => serial.push(b), pin: () => {} });
  const dev = createDevice(model, pins, machine.pinIo(), options)!;
  let state: DeviceState = dev.poll() ?? {};
  return {
    machine,
    dev,
    text: () => String.fromCharCode(...serial),
    say: (line: string) => machine.writeSerial([...`${line}\n`].map((c) => c.charCodeAt(0))),
    run: (ms: number) => machine.run(ms * MS),
    state: () => (state = dev.poll() ?? state),
  };
}
