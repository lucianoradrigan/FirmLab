import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import {
  type BehavioralAdapter,
  type BehavioralFirmware,
  createBehavioralAdapter,
} from "@embedded-ia/sim-core/behavioral";
import { useFrameLoop } from "@/lib/animation";

/**
 * Runs a lab's behavioral firmware behind the SimAdapter contract (packages/sim-core): a new
 * adapter per firmware (a new firmware is a new flash), virtual time advanced by the frame loop
 * while the widget is on screen. `connect` subscribes before boot, so it sees the boot output.
 */
export function useBehavioralSim<S>(
  firmware: BehavioralFirmware<S>,
  target: RefObject<Element | null>,
  connect: (sim: BehavioralAdapter<S>) => void,
  onFrame?: (sim: BehavioralAdapter<S>) => void,
): RefObject<BehavioralAdapter<S> | null> {
  const sim = useRef<BehavioralAdapter<S> | null>(null);
  const attach = useEffectEvent(connect);
  useEffect(() => {
    const adapter = createBehavioralAdapter(firmware);
    sim.current = adapter;
    attach(adapter);
    void adapter.load({ kind: "behavioral" });
    return () => {
      adapter.dispose();
      sim.current = null;
    };
  }, [firmware]);
  useFrameLoop(target, ({ dt }) => {
    const adapter = sim.current;
    if (!adapter) return;
    adapter.step(dt * 1000);
    onFrame?.(adapter);
  });
  return sim;
}
