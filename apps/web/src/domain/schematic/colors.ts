import type { NetBus } from "./netlist";

// Etapa 20.5: one colour per bus, the same in the SVG (light theme; the dark one lightens them in
// CSS), the PDF and the 3D wires. Each net also says its name and bus in text: colour is never the
// only signal.
export const BUS_COLOR: Readonly<Record<NetBus, string>> = {
  i2c: "#0b6bcb",
  spi: "#8e24aa",
  uart: "#00897b",
  gpio: "#546e7a",
  adc: "#e65100",
  pwm: "#c2185b",
  power: "#c62828",
  gnd: "#37474f",
};

export const BUS_ORDER: readonly NetBus[] = ["i2c", "spi", "uart", "gpio", "adc", "pwm", "power", "gnd"];
