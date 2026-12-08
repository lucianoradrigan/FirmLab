import { Emitter, samePin } from "./emitter.ts";
import type {
  PinEvent,
  PinState,
  SerialChunk,
  SerialTone,
  SimAdapter,
  SimProgram,
  SimStatus,
} from "./types.ts";

/** Lo que el firmware hace en respuesta a algo: su estado nuevo y lo que escribe por serie. */
export interface Step<S> {
  readonly state: S;
  readonly serial?: readonly (readonly [string, SerialTone])[];
  /** El firmware se detiene (p. ej. Error_Handler). */
  readonly halt?: string;
}

/**
 * La lógica de un lab reescrita en TS, como funciones puras del tiempo de simulación (ms desde el
 * reset). Es la misma regla que ya siguen los simuladores de esp-labs-web: la vista solo dibuja.
 */
export interface BehavioralFirmware<S> {
  boot(): Step<S>;
  /** Avanza el firmware de `from` a `to` ms (los eventos internos ocurren dentro del intervalo). */
  advance(state: S, from: number, to: number): Step<S>;
  /** Texto escrito por el monitor serie en el instante `at`. */
  serialIn?(state: S, text: string, at: number): Step<S>;
  /** Una entrada de la placa cambia en el instante `at`. */
  input?(state: S, pin: string, value: number, at: number): Step<S>;
  /** Los pines que maneja el programa, en el instante `at`. */
  pins(state: S, at: number): Readonly<Record<string, PinState>>;
}

/** Un SimAdapter sobre un firmware conductual, con tiempo virtual que avanza con step(). */
export interface BehavioralAdapter<S> extends SimAdapter {
  readonly kind: "behavioral";
  /** Tiempo de simulación actual, en ms desde el reset. */
  now(): number;
  /** Estado interno del firmware, para las vistas que lo dibujan (buffers, contadores). */
  state(): S;
}

export function createBehavioralAdapter<S>(firmware: BehavioralFirmware<S>): BehavioralAdapter<S> {
  const serial = new Emitter<SerialChunk>();
  const pinEvents = new Emitter<PinEvent>();
  const statusEvents = new Emitter<SimStatus>();
  let time = 0;
  let current: S;
  let pinMap = new Map<string, PinState>();
  let status: SimStatus = { state: "idle" };

  const setStatus = (next: SimStatus) => {
    status = next;
    statusEvents.emit(next);
  };

  const publishPins = () => {
    const next = new Map(Object.entries(firmware.pins(current, time)));
    for (const [pin, state] of next)
      if (!samePin(pinMap.get(pin), state)) pinEvents.emit({ pin, state, at: time });
    pinMap = next;
  };

  const apply = (step: Step<S>) => {
    current = step.state;
    for (const [text, tone] of step.serial ?? []) serial.emit({ text, tone, at: time });
    publishPins();
    if (step.halt !== undefined) setStatus({ state: "halted", reason: step.halt });
  };

  const running = () => status.state === "running";

  const boot = () => {
    time = 0;
    pinMap = new Map();
    setStatus({ state: "running" });
    apply(firmware.boot());
  };

  return {
    kind: "behavioral",
    async load(program: SimProgram) {
      if (program.kind !== "behavioral")
        throw new Error("A behavioral adapter runs the lab's TS model, not a firmware image");
      boot();
    },
    reset: boot,
    step(ms) {
      if (!running() || !(ms > 0)) return;
      const from = time;
      time += ms;
      apply(firmware.advance(current, from, time));
    },
    writeSerial(text) {
      if (running() && firmware.serialIn) apply(firmware.serialIn(current, text, time));
    },
    setInput(pin, value) {
      if (running() && firmware.input) apply(firmware.input(current, pin, value, time));
    },
    pins: () => pinMap,
    status: () => status,
    now: () => time,
    state: () => current,
    onSerial: (listener) => serial.on(listener),
    onPin: (listener) => pinEvents.on(listener),
    onStatus: (listener) => statusEvents.on(listener),
    dispose() {
      serial.clear();
      pinEvents.clear();
      statusEvents.clear();
      status = { state: "idle" };
    },
  };
}
