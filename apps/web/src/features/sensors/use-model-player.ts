import type { ModelReading, SensorModelEngine } from "@firmlab/sim-core/sensors";
import { useEffect, useRef, useState } from "react";
import type { LoadedSensorModel } from "@/platform/sensor-model-registry";
import { DEFAULT_SEED, startEngine } from "./engine";

/** How often the page samples the model and sends it on (10 Hz: smooth enough, light on the engines). */
export const TICK_MS = 100;
/** What the live chart keeps: the last 30 s. */
export const HISTORY_S = 30;

export interface ChartSample {
  readonly t: number;
  readonly values: Readonly<Record<string, number>>;
}

export type PlayerStatus = "loading" | "ready" | "error";

export interface ModelPlayer {
  readonly status: PlayerStatus;
  readonly playing: boolean;
  /** Seconds of model time. */
  readonly t: number;
  readonly reading: ModelReading | null;
  readonly history: readonly ChartSample[];
  /** A table's input (an angle, a height). */
  readonly input: number;
  readonly play: () => void;
  readonly pause: () => void;
  readonly restart: () => void;
  readonly trigger: () => void;
  readonly setInput: (x: number) => void;
}

/** Keeps the samples of the last HISTORY_S seconds. */
export function appendSample(history: readonly ChartSample[], sample: ChartSample): ChartSample[] {
  const from = sample.t - HISTORY_S;
  const kept = history.filter((s) => s.t >= from && s.t <= sample.t);
  kept.push(sample);
  return kept;
}

/**
 * A model played in the page: loads it (a replay's CSV on demand), then, while playing, samples
 * it every TICK_MS and hands each reading to `onReading` (the emulator, a virtual node). `base`
 * is what the manual sliders say: the value noise and responses are added to.
 */
export function useModelPlayer(
  loaded: LoadedSensorModel | null,
  options: { readonly seed?: number; readonly base: Readonly<Record<string, number>>; readonly autoplay?: boolean; readonly onReading?: (r: ModelReading) => void },
): ModelPlayer {
  const seed = options.seed ?? DEFAULT_SEED;
  const [engine, setEngine] = useState<{ id: string; seed: number; engine: SensorModelEngine } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [playing, setPlaying] = useState(options.autoplay ?? true);
  const [t, setT] = useState(0);
  const [reading, setReading] = useState<ModelReading | null>(null);
  const [history, setHistory] = useState<readonly ChartSample[]>([]);
  const [input, setInputState] = useState(0);
  const clock = useRef(0);
  const onReading = useRef(options.onReading);
  const base = useRef(options.base);
  useEffect(() => {
    onReading.current = options.onReading;
    base.current = options.base;
  });

  const id = loaded?.model.id ?? null;
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    startEngine(loaded, seed).then(
      (e) => {
        if (!live) return;
        e.setBase(base.current);
        setEngine({ id: loaded.model.id, seed, engine: e });
        setFailed(null);
        clock.current = 0;
        setT(0);
        setHistory([]);
        setReading(null);
        if (loaded.model.tipo === "tabla") setInputState(e.tableRange().min);
      },
      () => {
        if (live) setFailed(loaded.model.id);
      },
    );
    return () => {
      live = false;
    };
  }, [loaded, seed]);

  const current = engine && engine.id === id && engine.seed === seed ? engine.engine : null;

  // The manual values are the base of noise and responses: they follow the sliders.
  useEffect(() => {
    current?.setBase(options.base);
  }, [current, options.base]);

  useEffect(() => {
    if (!current || !playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      clock.current += (now - last) / 1000;
      last = now;
      const at = clock.current;
      const r = current.sample(at);
      setT(at);
      setReading(r);
      setHistory((h) => appendSample(h, { t: at, values: r.values }));
      onReading.current?.(r);
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [current, playing]);

  const status: PlayerStatus = failed === id ? "error" : current ? "ready" : "loading";
  return {
    status,
    playing,
    t,
    reading,
    history,
    input,
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    restart: () => {
      if (!current) return;
      current.reset();
      current.setBase(options.base);
      clock.current = 0;
      const r = current.sample(0);
      setT(0);
      setReading(r);
      setHistory([{ t: 0, values: r.values }]);
      onReading.current?.(r);
    },
    trigger: () => current?.trigger(),
    setInput: (x: number) => {
      setInputState(x);
      current?.setInput(x);
    },
  };
}
