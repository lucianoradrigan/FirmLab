// Línea P, P6: the systems labs' plants, as the page connects them, for the kits' data and faults.
import type { DeviceModel } from "../parts/devices.ts";

const ARM = { SDA: "PC4", SCL: "PC5" };
export const PLANTS: Readonly<Record<string, { model: DeviceModel; pins: Record<string, string>; options: Record<string, number> }>> = {
  "SYS-01": { model: "battery-pack", pins: { LOAD: "PB1", VBAT: "PC0" }, options: { cells: 3, amps: 8, fast: 60 } },
  "SYS-02": { model: "encoder-motor", pins: { A: "PD2", B: "PD3", STBY: "PD6", AIN1: "PD7", AIN2: "PB0", PWMA: "PB1" }, options: {} },
  "SYS-03": { model: "step-dir", pins: { STEP: "PD3", DIR: "PB0", ENABLE: "PD7" }, options: { microsteps: 16 } },
  "SYS-04": { model: "mosfet-load", pins: { GATE: "PD6" }, options: { gateVolts: 5, diode: 1, logicLevel: 1 } },
  "SYS-05": { model: "linear-actuator", pins: { IN1: "PD5", IN2: "PD6", HOME: "PD2", END: "PD3", SENSE: "PC0" }, options: {} },
  "SYS-06": { model: "thermal-plate", pins: { HEAT: "PB0", TEMP: "PC0" }, options: { tau: 20, delay: 2 } },
  "SYS-07": { model: "esc", pins: { SIGNAL: "PB1" }, options: { kv: 1000, cells: 2, fast: 1 } },
  "SYS-08": { model: "pca-arm", pins: ARM, options: {} },
  "SYS-09": { model: "rover", pins: { LA: "PD2", LB: "PD4", RA: "PD3", RB: "PD5", LPWM: "PB1", LDIR: "PD7", RPWM: "PB2", RDIR: "PB0" }, options: { seed: 1 } },
  "SYS-10": { model: "cnc-axis", pins: { STEP: "PD3", DIR: "PB0", ENABLE: "PD7", HOME: "PD2" }, options: {} },
  "SYS-11": { model: "as5600", pins: ARM, options: { rpm: 20 } },
  "SYS-12": { model: "bus-servos", pins: { TX: "PB3", RX: "PB2", DIR: "PD2" }, options: {} },
  "SYS-13": { model: "balancer", pins: { A: "PD2", B: "PD3", STBY: "PD6", AIN1: "PD7", AIN2: "PB0", PWMA: "PB1", ...ARM }, options: { seed: 1 } },
};
