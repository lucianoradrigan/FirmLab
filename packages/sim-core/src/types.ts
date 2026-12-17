// El contrato que comparten todas las formas de ejecutar un lab (docs/arquitectura.md §4): el simulador
// conductual en el navegador y los emuladores del servidor (QEMU, Renode) detrás de un WebSocket.
// La interfaz no sabe qué hay detrás: la UI de un lab habla siempre con un SimAdapter.

export type Unsubscribe = () => void;

/** Cómo se ve un pin desde fuera del chip. */
export type PinState =
  | { readonly kind: "digital"; readonly level: 0 | 1 }
  /** Salida PWM: frecuencia en Hz y ciclo de trabajo 0..1. */
  | { readonly kind: "pwm"; readonly hz: number; readonly duty: number }
  /** Tensión en voltios (entrada analógica o salida del DAC). */
  | { readonly kind: "analog"; readonly volts: number }
  /** Un LED direccionable (WS2812) en ese pin: el último color que recibió, 0..255 por canal. */
  | { readonly kind: "rgb"; readonly r: number; readonly g: number; readonly b: number };

/** Un cambio de pin, con el instante de simulación en que ocurrió (ms desde el reset). */
export interface PinEvent {
  readonly pin: string;
  readonly state: PinState;
  readonly at: number;
}

export type SerialTone = "plain" | "info" | "warn" | "error";

/** Texto que el firmware escribió por la consola serie. */
export interface SerialChunk {
  readonly text: string;
  readonly tone: SerialTone;
  readonly at: number;
}

export type SimStatus =
  | { readonly state: "idle" }
  | { readonly state: "running" }
  /** El firmware se detuvo (Error_Handler, panic, un periférico que el emulador no tiene). */
  | { readonly state: "halted"; readonly reason: string }
  | { readonly state: "error"; readonly reason: string };

/** Qué se ejecuta: la lógica del lab reescrita en TS, o el binario real compilado. */
export type SimProgram =
  | { readonly kind: "behavioral" }
  | {
      readonly kind: "firmware";
      /** Placa del pack (packs/boards/<id>). */
      readonly board: string;
      readonly format: "elf" | "bin" | "hex" | "py" | "wasm";
      /** Dónde lo publicó el servicio de compilación. */
      readonly url: string;
    };

export interface SimAdapter {
  /** "behavioral": tiempo virtual, avanza con step(). "emulator": tiempo propio del servidor. */
  readonly kind: "behavioral" | "emulator";
  load(program: SimProgram): Promise<void>;
  reset(): void;
  /** Avanza el tiempo virtual. Los emuladores corren solos: para ellos no hace nada. */
  step(ms: number): void;
  /** Escribe en la entrada serie del firmware, como el monitor serie. */
  writeSerial(text: string): void;
  /** Cambia una entrada (botón, nivel analógico) del lado de la placa. */
  setInput(pin: string, value: number): void;
  /** Estado actual de los pines que el programa maneja. */
  pins(): ReadonlyMap<string, PinState>;
  status(): SimStatus;
  onSerial(listener: (chunk: SerialChunk) => void): Unsubscribe;
  onPin(listener: (event: PinEvent) => void): Unsubscribe;
  onStatus(listener: (status: SimStatus) => void): Unsubscribe;
  dispose(): void;
}
