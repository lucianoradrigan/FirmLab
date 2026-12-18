// Etapa 23.2: a relay module. Its input switches the coil through the module's transistor; many
// modules switch on with a low input (activeLow).
import type { PinState } from "../types.ts";
import { levelOf } from "./pins.ts";

export interface RelayState {
  readonly closed: boolean | null;
}

export function relayFromPin(state: PinState | undefined, activeLow = false): RelayState {
  const level = levelOf(state);
  if (level === null) return { closed: null };
  return { closed: activeLow ? level === 0 : level === 1 };
}
