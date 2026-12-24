import { diagnoseRadio, type Diagnosis } from "@firmlab/sim-core/diagnosis";
import { channelOf, ESPNOW_MAX_BYTES, type IotState } from "./iot";
import { byDistance, hopsOf, linkBudgets } from "./iot-radio";
import type { NetworkView } from "./iot-sim";

const REASONS = ["signal", "collision", "channel", "size"] as const;

/** Línea T, T5: what is wrong on each link of a network, from its last frames and its log. */
export function networkDiagnoses(iot: IotState, view: Pick<NetworkView, "frames" | "log">): Diagnosis[] {
  const node = (id: string) => iot.nodes.find((n) => n.id === id);
  return iot.links.flatMap((l) => {
    const names = [node(l.from)?.name ?? l.from, node(l.to)?.name ?? l.to];
    const air = byDistance(l);
    // Two links through one access point share its hop: a frame there counts for both.
    const hops = hopsOf(l);
    const frames = air ? view.frames.filter((f) => hops.some(([from, to]) => f.from === from && f.to === to)).map((f) => f.outcome) : view.log.filter((e) => e.link === l.id && (e.kind === "publish" || e.reason)).map((e) => e.reason ?? "");
    const lost = Object.fromEntries(REASONS.map((r) => [r, frames.filter((f) => f === r).length]));
    const worst = air ? linkBudgets(iot, l).reduce((a, b) => (b.budget.marginDb < a.budget.marginDb ? b : a)).budget : null;
    return diagnoseRadio({
      names,
      marginDb: worst?.marginDb ?? null,
      ...(worst ? { rssiDbm: worst.rssiDbm } : {}),
      frames: frames.length,
      lost,
      channels: [channelOf(node(l.from)), channelOf(node(l.to))],
      bytes: { sent: Math.max(0, ...view.log.filter((e) => e.link === l.id).map((e) => e.bytes ?? 0)), max: ESPNOW_MAX_BYTES },
    });
  });
}
