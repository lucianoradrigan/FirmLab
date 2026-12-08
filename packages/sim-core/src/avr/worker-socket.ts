// A SocketLike over a Web Worker, so createWebSocketAdapter talks to the avr8js worker exactly as
// it talks to a server emulator over a WebSocket. The worker is ready as soon as it exists.
import type { SocketLike } from "../websocket.ts";

type Listener = ((event: { data: unknown }) => void) | (() => void);

export interface WorkerLike {
  postMessage(message: string): void;
  terminate(): void;
  addEventListener(type: "message" | "error", listener: (event: { data: unknown }) => void): void;
}

export function workerSocket(worker: WorkerLike): SocketLike {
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
  function addEventListener(type: "open" | "close" | "error", listener: () => void): void;
  function addEventListener(type: "message", listener: (event: { data: unknown }) => void): void;
  function addEventListener(type: "open" | "close" | "error" | "message", listener: Listener): void {
    if (type === "message") worker.addEventListener("message", listener);
    else listeners[type].push(listener);
  }
  return {
    get readyState() {
      return state;
    },
    send: (data) => worker.postMessage(data),
    close() {
      if (state === 3) return;
      state = 3;
      worker.terminate();
      fire("close");
    },
    addEventListener,
  };
}
