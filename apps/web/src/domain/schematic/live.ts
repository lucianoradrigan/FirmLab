import type { I2cLogEntry } from "@firmlab/sim-core/protocol";
import type { PinState } from "@firmlab/sim-core/types";
import type { IotState } from "../iot";
import type { LogEntry } from "../iot-sim";
import { mcuPinOf } from "../project-wiring";
import type { Netlist } from "./netlist";

// Etapa 20.5 and 20.6: what the simulation says about each net and each wire, for the schematic
// and the 3D view. Three sources, all from real simulations: the pins of a board running in its
// emulator (level, PWM duty, volts), its I²C transaction log (Etapa 18), and the network simulation
// of the IoT section, where each telemetry message a node sends is a reading of its sensor.
// Pure: the views call it with what they have and the time.

/** How long a bus stays "busy" after a transaction, so the eye can catch it. */
export const ACTIVITY_MS = 700;

export interface NetLive {
  readonly level?: 0 | 1;
  readonly duty?: number;
  readonly volts?: number;
  /** The last transaction, when recent: its text (for the label) and when. */
  readonly activity?: { readonly at: number; readonly text: string };
}

export interface LiveInput {
  /** board → its pins as the emulator reports them (pin names as the emulator uses them). */
  readonly pins: ReadonlyMap<string, ReadonlyMap<string, PinState>>;
  /** board → its last I²C transaction and when it was seen (ms, same clock as `now`). */
  readonly i2c: ReadonlyMap<string, { readonly entry: I2cLogEntry; readonly at: number }>;
  /** board → its last message on the network simulation and when (ms, same clock as `now`). */
  readonly traffic: ReadonlyMap<string, { readonly text: string; readonly at: number }>;
  readonly now: number;
}

const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/** "0x77 R 0x1D" — the device, read or write, the register: short enough for a label. */
export const i2cText = (e: I2cLogEntry): string => `${hex(e.address)} ${e.op === "read" ? "R" : "W"}${e.reg === null ? "" : ` ${hex(e.reg)}`}${e.ack ? "" : " NACK"}`;

export function liveNets(n: Netlist, input: LiveInput): Map<string, NetLive> {
  const out = new Map<string, NetLive>();
  // Pins: the net of each board pin, from what its emulator reports.
  for (const [key, net] of n.pinNets) {
    const [board = "", pin = ""] = key.split("|");
    const pins = input.pins.get(board);
    const state = pins?.get(pin) ?? pins?.get(mcuPinOf(pin));
    if (!state) continue;
    if (state.kind === "digital") out.set(net, { level: state.level });
    else if (state.kind === "pwm") out.set(net, { duty: state.duty, level: state.duty > 0 ? 1 : 0 });
    else if (state.kind === "analog") out.set(net, { volts: state.volts });
  }
  // The I²C nets of a board: busy while its log moves, or while its node sends.
  const i2cNets = (board: string) =>
    n.nets.filter((x) => x.bus === "i2c" && [...n.pinNets].some(([k, v]) => v === x.name && k.startsWith(`${board}|`))).map((x) => x.name);
  for (const [board, last] of input.i2c) {
    if (input.now - last.at > ACTIVITY_MS) continue;
    for (const net of i2cNets(board)) out.set(net, { ...out.get(net), activity: { at: last.at, text: i2cText(last.entry) } });
  }
  for (const [board, last] of input.traffic) {
    if (input.now - last.at > ACTIVITY_MS) continue;
    for (const net of i2cNets(board)) if (!out.get(net)?.activity) out.set(net, { ...out.get(net), activity: { at: last.at, text: last.text } });
  }
  return out;
}

/** board → its last message in the network simulation's log: a node's publish is a sensor reading. */
export function trafficOf(iot: IotState, log: readonly LogEntry[], now: (t: number) => number): Map<string, { text: string; at: number }> {
  // The log names a station (Línea T, T2: by its name when it has one, not by its id).
  const boardOf = new Map(iot.nodes.flatMap((node) => [[node.id, node.board] as const, [node.name, node.board] as const]));
  const out = new Map<string, { text: string; at: number }>();
  for (const e of log) {
    if (e.kind !== "publish") continue;
    const board = boardOf.get(e.from);
    if (board) out.set(board, { text: `MQTT #${e.seq ?? "?"}`, at: now(e.t) });
  }
  return out;
}

/** What a label adds in text, so that the state never depends on colour alone. */
export function liveText(l: NetLive | undefined): string {
  if (!l) return "";
  const parts: string[] = [];
  if (l.duty !== undefined) parts.push(`∿ ${Math.round(l.duty * 100)} %`);
  else if (l.level !== undefined) parts.push(l.level ? "▲ 1" : "▼ 0");
  if (l.volts !== undefined) parts.push(`${l.volts.toFixed(2)} V`);
  if (l.activity) parts.push(`↔ ${l.activity.text}`);
  return parts.join("  ");
}
