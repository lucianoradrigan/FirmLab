import type { EmulatorAdapter } from "@firmlab/sim-core";
import { type DeviceModel, type DeviceState, PagePlant } from "@firmlab/sim-core/parts";

/** How often the plant moves, ms. */
const PAGE_MS = 50;

export interface RunningPlant {
  input(values: Readonly<Record<string, number>>): void;
  stop(): void;
}

/**
 * Línea T, T2d: QEMU tells the pins and runs no plant next to its CPU: this page moves it, with the
 * simulated time that went by at the emulator's own pace.
 */
export function runInPage(
  adapter: EmulatorAdapter,
  device: { readonly model: DeviceModel; readonly pins: Readonly<Record<string, string>>; readonly options: Readonly<Record<string, number>> },
  tell: (state: DeviceState) => void,
): RunningPlant {
  const plant = new PagePlant(device.model, device.pins, device.options);
  const off = adapter.onPin((e) => plant.pin(e.pin, e.state));
  let last = performance.now();
  const timer = window.setInterval(() => {
    const now = performance.now();
    // a tab in the background wakes up once a second at most: the plant does not jump further
    const seconds = Math.min(now - last, 1000) / 1000;
    last = now;
    const state = adapter.status().state === "running" ? plant.advance(seconds * adapter.flow()) : null;
    if (state) tell(state);
  }, PAGE_MS);
  return {
    input: (values) => plant.input(values),
    stop() {
      off();
      window.clearInterval(timer);
    },
  };
}
