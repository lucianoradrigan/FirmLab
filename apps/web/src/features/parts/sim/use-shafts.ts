import type { Playback } from "@firmlab/sim-core";
import type { MotorShaft } from "@firmlab/sim-core/parts";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { WiredPart } from "@/domain/parts/live";
import type { Shafts } from "@/domain/parts/scene-live";
import { VIEW_MS } from "@/features/emulator/use-live-view";

// Línea T, T2.4: the motors' shafts as the texts and the 2D show them: looked at ten times a second,
// rendered when the speed, the current or the mode written changed. The 3D reads them by itself.

const NONE: ReadonlyMap<string, MotorShaft> = new Map();
const said = (m: ReadonlyMap<string, MotorShaft>) => [...m].map(([id, s]) => `${id} ${s.mode} ${Math.round(s.rpm)} ${Math.round(s.currentMa)}`).join();

export function useShafts(playback: Playback | undefined, shafts: Shafts | undefined, parts: readonly WiredPart[]): ReadonlyMap<string, MotorShaft> {
  const [now, setNow] = useState(NONE);
  const latest = useRef(parts);
  useEffect(() => {
    latest.current = parts;
  });
  useEffect(() => {
    if (!playback || !shafts) return;
    const id = window.setInterval(() => {
      const t = playback.position(performance.now());
      const next = new Map(
        latest.current.flatMap((p) => {
          const s = shafts.at(p, t);
          return s ? [[p.id, s] as const] : [];
        }),
      );
      setNow((before) => (said(before) === said(next) ? before : next));
    }, VIEW_MS);
    return () => window.clearInterval(id);
  }, [playback, shafts]);
  return now;
}

/** T2b.3: the battery holders switched off, in every view of the run. */
export const useOff = (shafts: Shafts): ReadonlySet<string> => useSyncExternalStore(shafts.onLoads, shafts.allOff);

/** The student's load on each motor, 0…1: the same in every view of the run. */
export const useLoads = (shafts: Shafts): ReadonlyMap<string, number> => useSyncExternalStore(shafts.onLoads, shafts.allLoads);
