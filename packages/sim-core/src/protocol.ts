// Mensajes entre la web y un emulador del servidor (api/emulate, Etapa 6), sobre un WebSocket.
// JSON, un mensaje por frame, con versión: el servidor rechaza una versión que no conoce.
// Ambos lados validan con estos esquemas; un mensaje inválido se descarta y se informa.
import * as z from "zod/mini";
import { I2C_MODELS } from "./sensors/catalog.ts";

export const PROTOCOL_VERSION = 1;

const Pin = z.string().check(z.minLength(1));
const Byte = z.int().check(z.gte(0), z.lte(255));

export const PinStateSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("digital"), level: z.union([z.literal(0), z.literal(1)]) }),
  z.strictObject({
    kind: z.literal("pwm"),
    hz: z.number().check(z.nonnegative()),
    duty: z.number().check(z.gte(0), z.lte(1)),
  }),
  z.strictObject({ kind: z.literal("analog"), volts: z.number() }),
  z.strictObject({ kind: z.literal("rgb"), r: Byte, g: Byte, b: Byte }),
]);

/** Web → servidor. */
export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("load"),
    board: z.string(),
    // "hex": an Intel HEX for an emulator in the browser (avr8js, Etapa 11.2). "py": a Python
    // program for the Raspberry Pi in the browser (Pyodide, Etapa 14.3).
    format: z.enum(["elf", "bin", "hex", "py", "wasm"]),
    url: z.string(),
  }),
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("reset") }),
  // Etapa 15.3: ask the program to end before its worker is terminated (the Pi's Python stops as
  // with Ctrl+C and answers with a status). A server emulator, or avr8js, needs no notice.
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("stop") }),
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("serial"), data: z.string() }),
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("input"),
    pin: Pin,
    value: z.number(),
  }),
  // Etapa 14.3 / 14.6: an I²C sensor on the board's bus (sim-core's model, by name), attached the
  // first time and then given the values the student sets, in the part's units ("ax" in g…).
  // The engines in the browser take it (avr8js, the Pi); a server emulator ignores it.
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("i2c"),
    model: z.enum(I2C_MODELS),
    address: z.int().check(z.gte(0x08), z.lte(0x77)),
    values: z.record(z.string(), z.number()),
    // Etapa 17.3: a sensor model's extras (sensors/model-binding.ts): the chip's calibration,
    // applied once, and a capture's raw registers (null: back to the values).
    raw: z.optional(z.nullable(z.record(z.string(), z.number()))),
    calibration: z.optional(
      z.strictObject({
        registros: z.optional(z.record(z.string(), z.int())),
        otp: z.optional(z.array(z.int())),
        coeficientes: z.optional(z.record(z.string(), z.number())),
      }),
    ),
  }),
]);

/** Servidor → web. `at`: ms de simulación desde el reset. */
export const ServerMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("ready"),
    engine: z.string(),
    /** Estado de cada periférico en este emulador (como el pack de la placa). */
    peripherals: z.record(z.string(), z.enum(["ok", "partial", "blocks", "missing"])),
  }),
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("serial"),
    data: z.string(),
    at: z.number(),
  }),
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("pin"),
    pin: Pin,
    state: PinStateSchema,
    at: z.number(),
  }),
  /** How fast simulated time runs against the wall clock (1 = real time), about once a second. */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("speed"),
    ratio: z.number().check(z.nonnegative()),
  }),
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("status"),
    state: z.enum(["running", "halted", "error"]),
    reason: z.optional(z.string()),
  }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
