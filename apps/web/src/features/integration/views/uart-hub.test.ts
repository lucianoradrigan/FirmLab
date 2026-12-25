import type { EmulatorAdapter, Playback } from "@firmlab/sim-core";
import { expect, it } from "vitest";
import type { UartLinkPlan } from "@/domain/connections/uart-links";
import { UartHub } from "./uart-hub";

const plan: UartLinkPlan = { key: "k", a: "arduino-uno-r3", b: "esp32-s3-devkitc1", portA: "usart0", portB: "uart1", ab: true, ba: true, usb: false, problem: null };
const session = (peripherals: Record<string, string>) => ({
  adapter: { peripherals: () => peripherals, openUart() {}, onUartTx() {}, uarts: () => new Map() } as unknown as EmulatorAdapter,
  playback: { now: () => 0 } as unknown as Playback,
});

it("says when the server's emulator is from before its second serial port (C3.2)", () => {
  const hub = new UartHub();
  hub.setPlans([plan]);
  expect(hub.outdated(plan)).toEqual([]);
  hub.start(plan.a, session({ usart0: "ok" }));
  // Still starting: it has not said what it has.
  hub.start(plan.b, session({}));
  expect(hub.outdated(plan)).toEqual([]);
  hub.start(plan.b, session({ uart: "ok" }));
  expect(hub.outdated(plan)).toEqual([plan.b]);
  hub.start(plan.b, session({ uart: "ok", uart1: "missing" }));
  expect(hub.outdated(plan)).toEqual([plan.b]);
  hub.start(plan.b, session({ uart: "ok", uart1: "ok" }));
  expect(hub.outdated(plan)).toEqual([]);
});
