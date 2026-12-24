import type { I2cLogEntry } from "@firmlab/sim-core/protocol";
import type { Playback } from "@firmlab/sim-core";
import type { PinState } from "@firmlab/sim-core/types";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Shafts } from "@/domain/parts/scene-live";
import type { LiveInput } from "@/domain/schematic/live";
import type { LiveView } from "@/features/emulator/use-live-view";

// Etapa 20.5/20.6: what the project's simulations report, for the schematic and the 3D view: the
// pins and I²C log of the boards running from the project page, and the network simulation's
// messages. One store for the page; a run that ends leaves its board's last state.

type Listener = () => void;

/** A board's run: its recording and its motors' shafts. */
export interface ProjectBoardRun {
  readonly playback: Playback;
  readonly shafts: Shafts;
}

// The components are compiled (babel-plugin-react-compiler): what they read here has to be another
// object when it changed, never the same map with something else inside.
const without = <V>(m: ReadonlyMap<string, V>, key: string): ReadonlyMap<string, V> => new Map([...m].filter(([k]) => k !== key));

class ProjectLive {
  private pins: ReadonlyMap<string, ReadonlyMap<string, PinState>> = new Map();
  private i2c = new Map<string, { entry: I2cLogEntry; at: number }>();
  private traffic = new Map<string, { text: string; at: number }>();
  /** Línea T, T1.5: board → its run's recording, which the 3D views read frame by frame. */
  private runs: ReadonlyMap<string, ProjectBoardRun> = new Map();
  private views: ReadonlyMap<string, LiveView> = new Map();
  private loads: ReadonlyMap<string, number> = new Map();
  /** T2b.3: the battery holders switched off. */
  private off: ReadonlySet<string> = new Set();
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
  setView(board: string, view: LiveView) {
    this.pins = new Map(this.pins).set(board, view.pins);
    this.views = new Map(this.views).set(board, view);
    this.emit();
  }
  /** A board's run and what is known of it; each is another object when it changed. */
  readonly allLoads = () => this.loads;
  /** The load on each motor of a board, by its part. */
  setLoads(loads: ReadonlyMap<string, number>) {
    if (!loads.size) return;
    this.loads = new Map([...this.loads, ...loads]);
    this.emit();
  }
  readonly allOff = () => this.off;
  setOff(off: ReadonlySet<string>) {
    if (off.size === this.off.size && [...off].every((id) => this.off.has(id))) return;
    this.off = off;
    this.emit();
  }
  readonly allRuns = () => this.runs;
  readonly allViews = () => this.views;
  setRun(board: string, run: ProjectBoardRun | null) {
    const runs = new Map(this.runs);
    if (run) runs.set(board, run);
    else runs.delete(board);
    this.runs = runs;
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
      this.pins = new Map();
      this.views = new Map();
      this.i2c.clear();
      this.traffic.clear();
    } else {
      this.pins = without(this.pins, board);
      this.views = without(this.views, board);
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

export const useProjectRuns = (): ReadonlyMap<string, ProjectBoardRun> => useSyncExternalStore(projectLive.subscribe, projectLive.allRuns);
export const useProjectLoads = (): ReadonlyMap<string, number> => useSyncExternalStore(projectLive.subscribe, projectLive.allLoads);
export const useProjectViews = (): ReadonlyMap<string, LiveView> => useSyncExternalStore(projectLive.subscribe, projectLive.allViews);
export const useProjectOff = (): ReadonlySet<string> => useSyncExternalStore(projectLive.subscribe, projectLive.allOff);
