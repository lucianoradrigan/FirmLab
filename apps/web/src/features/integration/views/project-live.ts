import type { I2cLogEntry } from "@firmlab/sim-core/protocol";
import type { Playback } from "@firmlab/sim-core";
import type { PinState } from "@firmlab/sim-core/types";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { LiveInput } from "@/domain/schematic/live";

// Etapa 20.5/20.6: what the project's simulations report, for the schematic and the 3D view: the
// pins and I²C log of the boards running from the project page, and the network simulation's
// messages. One store for the page; a run that ends leaves its board's last state.

type Listener = () => void;

class ProjectLive {
  private pins = new Map<string, ReadonlyMap<string, PinState>>();
  private i2c = new Map<string, { entry: I2cLogEntry; at: number }>();
  private traffic = new Map<string, { text: string; at: number }>();
  /** Línea T, T1.5: board → its run's recording, which the 3D view reads frame by frame. */
  readonly playbacks = new Map<string, Playback>();
  private listeners = new Set<Listener>();
  private version = 0;
  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  snapshot = () => this.version;
  setPins(board: string, pins: ReadonlyMap<string, PinState>) {
    this.pins.set(board, pins);
    this.emit();
  }
  i2cEntry(board: string, entry: I2cLogEntry) {
    this.i2c.set(board, { entry, at: performance.now() });
    this.emit();
  }
  setTraffic(traffic: ReadonlyMap<string, { text: string; at: number }>) {
    for (const [board, t] of traffic) if ((this.traffic.get(board)?.at ?? -1) < t.at) this.traffic.set(board, t);
    this.emit();
  }
  clear(board?: string) {
    if (board === undefined) {
      this.pins.clear();
      this.i2c.clear();
      this.traffic.clear();
    } else {
      this.pins.delete(board);
      this.i2c.delete(board);
    }
    this.emit();
  }
  input(now: number): LiveInput {
    return { pins: this.pins, i2c: this.i2c, traffic: this.traffic, now };
  }
}

export const projectLive = new ProjectLive();

/** The live input, redrawn about 12 times a second while something reports. */
export function useProjectLive(): LiveInput {
  const version = useSyncExternalStore(projectLive.subscribe, projectLive.snapshot);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    // A transaction lights the bus for a moment: keep the clock moving for a second after it.
    const timer = window.setInterval(() => setNow(performance.now()), 80);
    const stop = window.setTimeout(() => window.clearInterval(timer), 1200);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [version]);
  return projectLive.input(now);
}
