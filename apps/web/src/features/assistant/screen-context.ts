import { describeDiagnoses, type Diagnosis } from "@firmlab/sim-core/diagnosis";
import { useEffect, useId, useSyncExternalStore } from "react";

// What the screens publish for the assistant: the emulator its serial tail and failed builds,
// the KiCad check its report, a guided lab its current step, a project its summary. A screen clears its part when it goes away.

export interface PublishedScreen {
  readonly serial: string;
  readonly build: string;
  readonly drc: string;
  /** The guided step on screen (Etapa 13.5): the tutor guides from it, without the solution. */
  readonly step: string;
  /** The multi-board project being edited (Etapa 13.6): boards, parts, links and warnings. */
  readonly project: string;
  /** Etapa 18.6: the last I²C transactions of an emulated sensor lab. */
  readonly i2c: string;
  /** Etapa 18.6: the sensor times of the run ("real" or "ideal"), for the guided checks. */
  readonly timing: string;
  /** Línea T, T5.3: what the simulation found wrong, by its rules (sim-core/diagnosis). */
  readonly diagnosis: string;
  /** Línea T, T6: what the simulations on screen say of themselves (domain/facts.ts), for the guided checks. */
  readonly facts: string;
}

const EMPTY: PublishedScreen = { serial: "", build: "", drc: "", step: "", project: "", i2c: "", timing: "", diagnosis: "", facts: "" };
let state: PublishedScreen = EMPTY;
const listeners = new Set<() => void>();

export const screenContext = {
  get: (): PublishedScreen => state,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  publish: (part: keyof PublishedScreen, value: string) => {
    if (state[part] === value) return;
    state = { ...state, [part]: value };
    for (const l of listeners) l();
  },
  reset: () => {
    state = EMPTY;
    found.clear();
    facts.clear();
    for (const l of listeners) l();
  },
};

export const usePublishedScreen = (): PublishedScreen =>
  useSyncExternalStore(screenContext.subscribe, screenContext.get, screenContext.get);

/** Publishes one part while the calling screen is mounted, and clears it when it goes away. */
export function usePublishScreen(part: keyof PublishedScreen, value: string): void {
  useEffect(() => {
    screenContext.publish(part, value);
  }, [part, value]);
  useEffect(() => () => screenContext.publish(part, ""), [part]);
}

const found = new Map<string, readonly Diagnosis[]>();

/** What one view found wrong; an empty list takes its part back. Several views add up. */
export function publishDiagnoses(source: string, list: readonly Diagnosis[]): void {
  if (list.length) found.set(source, list);
  else if (!found.delete(source)) return;
  screenContext.publish("diagnosis", describeDiagnoses([...found.values()].flat()));
}

export function usePublishDiagnoses(list: readonly Diagnosis[]): void {
  const source = useId();
  useEffect(() => publishDiagnoses(source, list), [source, list]);
  useEffect(() => () => publishDiagnoses(source, []), [source]);
}

const facts = new Map<string, string>();

function publishFacts(source: string, text: string): void {
  if (text) facts.set(source, text);
  else if (!facts.delete(source)) return;
  screenContext.publish("facts", [...facts.values()].join("\n"));
}

/** Línea T, T6: the facts of one view (domain/facts.ts), while it is on screen. Several views add up. */
export function usePublishFacts(text: string): void {
  const source = useId();
  useEffect(() => publishFacts(source, text), [source, text]);
  useEffect(() => () => publishFacts(source, ""), [source]);
}
