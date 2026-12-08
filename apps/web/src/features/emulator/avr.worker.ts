// The Arduino Uno's emulator (avr8js) in its own thread: packages/sim-core/src/avr/worker.ts
// serves the emulator protocol on this worker's messages.
import { serveAvr } from "@embedded-ia/sim-core/avr";

serveAvr(self);
