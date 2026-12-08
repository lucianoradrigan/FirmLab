// The Arduino Uno's emulator in the browser (Etapa 11.2): avr8js in a Web Worker.
export { parseIntelHex } from "./hex.ts";
export { AVR8JS_PERIPHERALS, AvrMachine, CLOCK_HZ } from "./machine.ts";
export { type Clock, serveAvr, type WorkerScopeLike } from "./worker.ts";
export { type WorkerLike, type WorkerSocketOptions, workerSocket } from "./worker-socket.ts";
