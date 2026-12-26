import type { ProjectState } from "../integration";
import type { Catalog } from "../project-wiring";
import { buildNetlist } from "../schematic/netlist";
import { busPins } from "./buses";

// Línea T, T3.5: which boards of a project can talk by UART when they run, read from the netlist:
// each TX must be on the net of the other's RX, and both on the same ground. Pure.

/** The port of each board's TX and RX pins, in its engine. C3.2: on the ESP32-S3 and the NUCLEO it is
 * not the console's: Serial1 on GPIO17/18, and USART1 on D1/D0 (PC4/PC5). */
const PORTS: Readonly<Record<string, string>> = { "arduino-uno-r3": "usart0", "raspberry-pi-5": "serial0", "raspberry-pi-zero-2w": "serial0", "esp32-s3-devkitc1": "uart1", "esp32-s3-wroom-1": "uart1", "nucleo-g474re": "usart1" };
/** The boards whose USB is that same port: a Pi hears them by the cable. */
const USB = new Set(["arduino-uno-r3", "raspberry-pi-5", "raspberry-pi-zero-2w"]);
const isPi = (board: string) => board.startsWith("raspberry-pi");

export type UartProblem = "noEngine" | "noGround" | "straight" | "noWires" | "oneWay";
export interface UartLinkPlan {
  readonly key: string;
  readonly a: string;
  readonly b: string;
  readonly portA: string;
  readonly portB: string;
  /** Whether a's TX reaches b's RX, and b's a's. */
  readonly ab: boolean;
  readonly ba: boolean;
  readonly usb: boolean;
  /** Why it does not work, or only one way; null when all is well. */
  readonly problem: UartProblem | null;
}

export function uartPlans(state: ProjectState, cat: Catalog): UartLinkPlan[] {
  const links = state.links.filter((l) => (l.bus === "uart" || l.bus === "usb-serial") && l.from !== l.to && state.boards.includes(l.from) && state.boards.includes(l.to));
  if (links.length === 0) return [];
  const net = buildNetlist(state, cat, { boardName: (b) => b, partName: (m) => m });
  const ground = (board: string) => net.components.find((c) => c.symbol === "board" && c.board === board)?.pins.find((p) => p.num === "GND" && p.fn === "GND")?.net;
  const plans = new Map<string, UartLinkPlan>();
  for (const l of links) {
    const { from: a, to: b } = l;
    const key = `${[a, b].sort().join("|")}|${l.bus}`;
    if (plans.has(key)) continue;
    const base = { key, a, b, portA: PORTS[a] ?? "", portB: PORTS[b] ?? "", ab: false, ba: false, usb: l.bus === "usb-serial" };
    if (!base.portA || !base.portB || (base.usb && !(USB.has(a) && USB.has(b)))) {
      plans.set(key, { ...base, problem: "noEngine" });
      continue;
    }
    if (base.usb) {
      // The USB cable brings the crossing and the ground: a Pi sees the Uno as /dev/ttyACM0.
      const ok = isPi(a) !== isPi(b);
      plans.set(key, { ...base, portA: isPi(a) ? "usb0" : base.portA, portB: isPi(b) ? "usb0" : base.portB, ab: ok, ba: ok, problem: ok ? null : "noEngine" });
      continue;
    }
    const [boardA, boardB] = [cat.board(a), cat.board(b)];
    const ua = boardA && busPins(boardA, cat).uart;
    const ub = boardB && busPins(boardB, cat).uart;
    const on = (board: string, pin: string | undefined) => (pin ? net.pinNets.get(`${board}|${pin}`) : undefined);
    const same = (x: string | undefined, y: string | undefined) => x !== undefined && x === y;
    const [txA, rxA, txB, rxB] = [on(a, ua?.tx), on(a, ua?.rx), on(b, ub?.tx), on(b, ub?.rx)];
    const clash = same(txA, txB);
    const ab = !clash && same(txA, rxB);
    const ba = !clash && same(txB, rxA);
    const grounded = same(ground(a), ground(b));
    const problem: UartProblem | null = clash || same(rxA, rxB) ? "straight" : !ab && !ba ? "noWires" : !grounded ? "noGround" : ab && ba ? null : "oneWay";
    plans.set(key, { ...base, ab: ab && grounded, ba: ba && grounded, problem });
  }
  return [...plans.values()];
}
