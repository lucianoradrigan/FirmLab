import type { MotorShaft } from "@firmlab/sim-core/parts";
import { type CanResult, type CanSetup, formatName, type Rs485Result, type Rs485Setup, type UartFormat, type UartLinkState } from "@firmlab/sim-core/serial";
import type { UartResult, UartExperiment } from "./emulator/uart-lab";
import { byDistance, linkBudgets } from "./iot-radio";
import type { IotState } from "./iot";
import type { NetworkView } from "./iot-sim";

// Línea T, T6: what a simulation says of itself, one line of «key=value» per view, so that a guided
// step can check it (StepCheck "state"). Numbers and codes only: no text of the student's.

const line = (kind: string, values: Readonly<Record<string, string | number>>): string =>
  [kind, ...Object.entries(values).map(([k, v]) => `${k}=${v}`)].join(" ");

/** A motor's shaft: how its driver has it, and how fast it turns. */
export const motorFacts = (shaft: MotorShaft): string => line("motor", { mode: shaft.mode, rpm: Math.round(Math.abs(shaft.rpm)), dir: Math.round(shaft.rpm) === 0 ? "still" : shaft.rpm > 0 ? "cw" : "ccw" });

/** The program's port and the monitor's. */
export const monitorFacts = (board: UartFormat | null, monitor: UartFormat, mismatch: boolean): string =>
  board ? line("monitor", { board: `${Math.round(board.baud)}-${formatName(board)}`, monitor: `${monitor.baud}-${formatName(monitor)}`, match: mismatch ? "no" : "yes" }) : "";

/** The experiment of the line's panel. */
export const lineFacts = (x: UartExperiment, r: UartResult): string =>
  line("line", { chip: x.chip, bytes: r.sent.length, reads: x.reads ? "yes" : "no", drift: x.drift, tx: `${x.tx.baud}-${formatName(x.tx)}`, rx: `${x.rx.baud}-${formatName(x.rx)}`, ...r.counts, same: r.same ? "yes" : "no" });

/** What crossed between two boards. */
export function linkFacts(problem: string | null, state: UartLinkState | null): string {
  if (problem) return line("uart-link", { problem });
  if (!state) return "";
  const errors = (w: UartLinkState["a"]) => Object.values(w.errors).reduce((n, e) => n + e, 0);
  return line("uart-link", { problem: "none", ab: state.a.received, ba: state.b.received, errors: errors(state.a) + errors(state.b), lost: state.a.lost + state.b.lost });
}

/** The last frames on the air that count: enough to say a share, few enough to follow a change. */
export const RADIO_WINDOW = 40;

/** The links by distance: the weakest margin, and what became of the last frames. */
export function radioFacts(iot: IotState, view: Pick<NetworkView, "frames">): string {
  const links = iot.links.filter(byDistance);
  if (links.length === 0) return "";
  const last = view.frames.slice(-RADIO_WINDOW);
  const share = (outcome: string) => (last.length ? Math.round((100 * last.filter((f) => f.outcome === outcome).length) / last.length) : 0);
  const margin = Math.min(...links.flatMap((l) => linkBudgets(iot, l).map((h) => h.budget.marginDb)));
  return line("radio", { frames: last.length, lost: share("signal"), collisions: share("collision"), margin: Math.round(margin) });
}

/** The RS-485 pair (BUS-01): when the driver was let go, and what each side read. */
export function rs485Facts(x: Rs485Setup, r: Rs485Result): string {
  const good = (list: Rs485Result["request"]) => `${list.filter((c) => c.ok).length}/${list.length}`;
  return line("rs485", { baud: x.baud, release: x.release, bias: x.bias ? "yes" : "no", swapped: x.swapped ? "yes" : "no", outcome: r.outcome, request: good(r.request), answer: good(r.answer), fight: Math.round(r.fightUs) });
}

/** The CAN bus (BUS-02): whose message went first (the nodes count from 1), the errors and who went off. */
export const canFacts = (x: CanSetup, r: CanResult): string =>
  line("can", {
    fault: x.fault,
    first: r.delivered[0] === undefined ? "none" : r.delivered[0] + 1,
    winners: r.attempts[0]?.winners.length ?? 0,
    tries: r.attempts.length,
    errors: r.attempts.filter((a) => a.outcome !== "ok").length,
    sent: r.delivered.length,
    off: r.counters.filter((c) => c.state === "off").length,
  });
