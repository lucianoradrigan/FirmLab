import type { PinState, Playback } from "@firmlab/sim-core";
import { dutyOf, type DeviceState, servoFromPin } from "@firmlab/sim-core/parts";
import { useEffect, useRef, useState } from "react";

// Línea T, T1.5: a run as its text and its 2D drawings show it, at the instant the student looks at
// (live, a little behind the program, or a past one). It is read from the recording ten times a
// second and rendered only when something changed: a pin that switches a thousand times a second
// costs no more than a still one. The 3D scenes read the recording themselves, frame by frame.

export const VIEW_MS = 100;

export interface LiveView {
  readonly pins: ReadonlyMap<string, PinState>;
  /** Each pin's light, 0…1, since the last look: a pulse shorter than that shows as on, once. */
  readonly light: ReadonlyMap<string, number>;
  readonly devices: ReadonlyMap<string, DeviceState>;
  /** The angle of the servo on each of the pins asked for; it holds the last one without a signal. */
  readonly angles: ReadonlyMap<string, number>;
  /** Whether this is the present: what a guided step may check. */
  readonly live: boolean;
}

export const EMPTY_VIEW: LiveView = { pins: new Map(), light: new Map(), devices: new Map(), angles: new Map(), live: true };

const sameMap = <V,>(a: ReadonlyMap<string, V>, b: ReadonlyMap<string, V>) => {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
};

/** The view for one look: `frame` is the stretch since the one before. */
export function viewAt(p: Playback, frame: { from: number; to: number }, before: LiveView, servoPins: readonly string[]): LiveView {
  const pins = p.pins.statesAt(frame.to);
  const light = new Map<string, number>();
  for (const [pin, state] of pins) light.set(pin, state.kind === "digital" ? (p.pins.meanDuty(pin, frame.from, frame.to) > 0 ? 1 : 0) : dutyOf(state));
  const devices = new Map<string, DeviceState>();
  for (const id of p.deviceIds()) {
    const state = p.deviceAt(id, frame.to);
    if (state) devices.set(id, state);
  }
  const angles = new Map<string, number>();
  for (const pin of servoPins) {
    const angle = servoFromPin(pins.get(pin), before.angles.get(pin) ?? null).angle;
    if (angle !== null) angles.set(pin, angle);
  }
  const next: LiveView = { pins, light, devices, angles, live: p.live };
  return next.live === before.live && sameMap(pins, before.pins) && sameMap(light, before.light) && sameMap(devices, before.devices) && sameMap(angles, before.angles) ? before : next;
}

export function useLiveView(playback: Playback, servoPins: readonly string[] = []): LiveView {
  const [view, setView] = useState(EMPTY_VIEW);
  const servos = useRef(servoPins);
  useEffect(() => {
    servos.current = servoPins;
  });
  useEffect(() => {
    const next = playback.frames();
    const id = window.setInterval(() => setView((before) => viewAt(playback, next(performance.now()), before, servos.current)), VIEW_MS);
    return () => window.clearInterval(id);
  }, [playback]);
  return view;
}
