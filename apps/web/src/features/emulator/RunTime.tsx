import { useCallback } from "react";
import { TimeBar } from "@/ui/TimeBar";
import type { useEmulator } from "./use-emulator";

/** Línea T, T1.4: the time bar of a run, while it goes and after it, for what it left recorded. */
export function RunTime({ emulator }: { readonly emulator: ReturnType<typeof useEmulator> }) {
  const { playback, capabilities, rate, setRate } = emulator.time;
  const read = useCallback(() => {
    const now = performance.now();
    return { ...playback.range(now), at: playback.position(now), live: playback.live };
  }, [playback]);
  const phase = emulator.phase.kind;
  if (phase !== "running" && phase !== "stopped") return null;
  return (
    <TimeBar
      capabilities={capabilities}
      running={phase === "running"}
      rate={rate}
      achieved={emulator.speed}
      read={read}
      onRate={setRate}
      onSeek={(at) => playback.seek(at, performance.now())}
      onLive={() => playback.goLive()}
    />
  );
}
