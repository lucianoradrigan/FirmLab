// A SocketLike over a Web Worker, so createWebSocketAdapter talks to the avr8js worker exactly as
// it talks to a server emulator over a WebSocket. The worker is ready as soon as it exists.
import type { SocketLike } from "../websocket.ts";

type Listener = ((event: { data: unknown }) => void) | (() => void);

export interface WorkerLike {
  postMessage(message: string): void;
  terminate(): void;
  addEventListener(type: "message" | "error", listener: (event: { data: unknown }) => void): void;
}

export interface WorkerSocketOptions {
  /**
   * Etapa 15.3: a message that asks the worker to finish on its own. On close the page stops
   * listening at once; the worker gets this message and is terminated when it answers with a
   * status, or after graceMs. (Firefox logs an error when a worker is terminated while it runs
   * WebAssembly; one that has finished, or waits, is terminated quietly.)
   */
  readonly stop?: { readonly message: string; readonly graceMs: number };
}

export function workerSocket(worker: WorkerLike, options: WorkerSocketOptions = {}): SocketLike {
  const listeners: Record<"open" | "close" | "error", Listener[]> = { open: [], close: [], error: [] };
  const fire = (type: "open" | "close" | "error") => {
    for (const l of listeners[type]) l({ data: undefined });
  };
  let state = 0;
  queueMicrotask(() => {
    if (state !== 0) return;
    state = 1;
    fire("open");
  });
  worker.addEventListener("error", () => fire("error"));
  const messages: ((event: { data: unknown }) => void)[] = [];
  let finished: (() => void) | undefined;
  worker.addEventListener("message", (event) => {
    // After close the page hears nothing more; the worker's last status ends the grace.
    if (state === 3) {
      if (finished && isStatus(event.data)) finished();
      return;
    }
    for (const l of messages) l(event);
  });
  function addEventListener(type: "open" | "close" | "error", listener: () => void): void;
  function addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  function addEventListener(type: "open" | "close" | "error" | "message", listener: Listener): void {
    if (type === "message") messages.push(listener as (event: { data: unknown }) => void);
    else listeners[type].push(listener);
  }
  return {
    get readyState() {
      return state;
    },
    send: (data) => worker.postMessage(data),
    close() {
      if (state === 3) return;
      const stop = options.stop;
      state = 3;
      if (stop) {
        const timer = setTimeout(() => finished?.(), stop.graceMs);
        finished = () => {
          finished = undefined;
          clearTimeout(timer);
          worker.terminate();
        };
        worker.postMessage(stop.message);
      } else worker.terminate();
      fire("close");
    },
    addEventListener,
  };
}

function isStatus(data: unknown): boolean {
  if (typeof data !== "string") return false;
  try {
    const parsed: unknown = JSON.parse(data);
    return typeof parsed === "object" && parsed !== null && "type" in parsed && parsed.type === "status";
  } catch {
    return false;
  }
}
