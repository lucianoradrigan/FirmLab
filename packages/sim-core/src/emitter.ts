import type { Unsubscribe } from "./types.ts";

/** Lista de oyentes mínima: un oyente que lanza no impide que los demás reciban el evento. */
export class Emitter<T> {
  readonly #listeners = new Set<(value: T) => void>();

  on(listener: (value: T) => void): Unsubscribe {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  emit(value: T): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener(value);
      } catch (error) {
        console.error("[sim-core] listener failed", error);
      }
    }
  }

  clear(): void {
    this.#listeners.clear();
  }
}

/** Dos estados de pin son el mismo (para emitir solo cambios). */
export const samePin = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
