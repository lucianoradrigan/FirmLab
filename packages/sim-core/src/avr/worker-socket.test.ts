import { describe, expect, it, vi } from "vitest";
import { workerSocket, type WorkerLike } from "./worker-socket.ts";

// Etapa 15.3: closing a socket that has a stop message asks the worker to finish before it is
// terminated; the page hears nothing more from it.
function fakeWorker() {
  const listeners: ((event: { data: unknown }) => void)[] = [];
  const worker = {
    posted: [] as string[],
    terminated: 0,
    postMessage(message: string) {
      worker.posted.push(message);
    },
    terminate() {
      worker.terminated++;
    },
    addEventListener(type: "message" | "error", listener: (event: { data: unknown }) => void) {
      if (type === "message") listeners.push(listener);
    },
    say: (data: string) => listeners.forEach((l) => l({ data })),
  };
  return worker satisfies WorkerLike;
}

describe("workerSocket", () => {
  it("without a stop message, close terminates at once", () => {
    const w = fakeWorker();
    const socket = workerSocket(w);
    socket.close();
    expect(w.terminated).toBe(1);
  });

  it("with one, close asks first and terminates when the worker answers with a status", () => {
    const w = fakeWorker();
    const socket = workerSocket(w, { stop: { message: "STOP", graceMs: 1000 } });
    const heard: unknown[] = [];
    const closed = vi.fn();
    socket.addEventListener("message", (e) => heard.push(e.data));
    socket.addEventListener("close", closed);
    w.say('{"type":"serial"}');
    socket.close();
    expect(closed).toHaveBeenCalledOnce();
    expect(w.posted).toEqual(["STOP"]);
    expect(w.terminated).toBe(0);
    w.say('{"type":"serial"}');
    w.say('{"type":"status","state":"halted"}');
    expect(w.terminated).toBe(1);
    expect(heard).toEqual(['{"type":"serial"}']);
  });

  it("terminates after the grace period if the worker never answers", () => {
    vi.useFakeTimers();
    try {
      const w = fakeWorker();
      workerSocket(w, { stop: { message: "STOP", graceMs: 1000 } }).close();
      vi.advanceTimersByTime(999);
      expect(w.terminated).toBe(0);
      vi.advanceTimersByTime(1);
      expect(w.terminated).toBe(1);
      w.say('{"type":"status"}');
      expect(w.terminated).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
