import type { McuPack } from "@firmlab/pack-schema/mcu";
import type { ModulePack } from "@firmlab/pack-schema/module";
import type { Board } from "./board";
import { type SimulationSupport, simulationSupport } from "./simulation-support";
import type { Track } from "./track";

// Etapa 14.2: what Labs holds, computed from the packs (never written by hand) for its entry
// page: per board, how many labs and how many written step by step, and where it simulates;
// the catalogue's sensors and where each one can be simulated. Pure: the caller hands in data.

export interface BoardLabs {
  readonly board: Board;
  /** The ids of its labs. */
  readonly ids: ReadonlySet<string>;
  /** Labs of the board's tracks (planned tracks have none yet). */
  readonly labs: number;
  readonly planned: number;
  /** Of those, the ones written step by step. */
  readonly guided: number;
  readonly sim: SimulationSupport;
}

export function boardLabs(
  boards: readonly Board[],
  tracks: readonly Track[],
  guidedIds: ReadonlySet<string>,
  mcus: ReadonlyMap<string, McuPack>,
): readonly BoardLabs[] {
  return boards.map((board) => {
    const offered = tracks.filter((track) => board.tracks.includes(track.id) && !track.planned);
    const planned = new Set(offered.flatMap((track) => track.plannedLessonIds ?? []));
    const ids = new Set(offered.flatMap((track) => track.lessonIds).filter((id) => !planned.has(id)));
    return {
      board,
      ids,
      labs: ids.size,
      planned: planned.size,
      guided: [...ids].filter((id) => guidedIds.has(id)).length,
      sim: simulationSupport({ mcu: board.mcu, emulator: board.simulation.emulator }, mcus),
    };
  });
}

export interface SensorSim {
  readonly module: ModulePack;
  /** The boards whose engine simulates it today (by the part's own simulation block). */
  readonly boards: readonly Board[];
}

/** The catalogue's sensors, each with the boards that can simulate it. */
export function sensorsIn(modules: Iterable<ModulePack>, labs: readonly BoardLabs[]): readonly SensorSim[] {
  return [...modules]
    .filter((m) => m.kind === "sensor")
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((module) => ({
      module,
      boards: labs.filter((l) => module.simulation.engines.some((e) => e === l.sim.engine)).map((l) => l.board),
    }));
}
