import type { EmulatorAdapter } from "@firmlab/sim-core";
import { useEffect, useState } from "react";
import { SerialMonitor } from "@/domain/emulator/serial-monitor";

/** Línea T, T3.3: the monitor of one emulator widget. It opens at the lab's own speed. */
export function useSerialMonitor(baud: number): SerialMonitor {
  const [monitor] = useState(() => new SerialMonitor(baud));
  useEffect(() => monitor.preset(baud), [monitor, baud]);
  return monitor;
}

/** A new run: what this board does with its port goes to the monitor. */
export function attachMonitor(monitor: SerialMonitor, adapter: EmulatorAdapter): void {
  monitor.begin();
  // C3.2: the port wired to another board is not the console this monitor listens to.
  adapter.onUart((c) => {
    if (c.port !== "uart1" && c.port !== "usart1") monitor.configured(c);
  });
}
