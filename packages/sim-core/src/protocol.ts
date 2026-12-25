// Mensajes entre la web y un emulador del servidor (api/emulate, Etapa 6), sobre un WebSocket.
// JSON, un mensaje por frame, con versión: el servidor rechaza una versión que no conoce.
// Ambos lados validan con estos esquemas; un mensaje inválido se descarta y se informa. La web salta
// los tipos que no conoce (un servidor más nuevo): así la versión 1 puede crecer (FEATURE_OF).
import * as z from "zod/mini";
import type { PowerSnapshot } from "./power.ts";
import { DEVICE_MODELS } from "./parts/devices.ts";
import { I2C_MODELS } from "./sensors/catalog.ts";
import { TIMING_MODES } from "./sensors/timing.ts";

export const PROTOCOL_VERSION = 1;

/** Línea T, T1: the slowest and the fastest a page may ask for. */
export const PACE_MIN = 0.1;
export const PACE_MAX = 4;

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
/** Línea T, T3.5: at most this many bytes in one `uart-tx` or `uart-rx`. */
export const UART_BATCH = 4096;
const Bytes = z.array(z.int().check(z.gte(0), z.lte(255))).check(z.maxLength(UART_BATCH));

export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("load"),
    board: z.string(),
    // "hex": an Intel HEX for an emulator in the browser (avr8js, Etapa 11.2). "py": a Python
    // program for the Raspberry Pi in the browser (Pyodide, Etapa 14.3).
    format: z.enum(["elf", "bin", "hex", "py", "wasm"]),
    url: z.string(),
    // Línea T, T0.1: what this page understands beyond version 1 as it was in 0.28 (FEATURE_OF).
    features: z.optional(z.array(z.string())),
  }),
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("reset") }),
  // Etapa 15.3: ask the program to end before its worker is terminated (the Pi's Python stops as
  // with Ctrl+C and answers with a status). A server emulator, or avr8js, needs no notice.
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("stop") }),
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("serial"), data: z.string() }),
  // Línea T, T3.5: a serial port wired to another board (or no longer): what it sends comes back as
  // `uart-tx`, byte by byte, and `uart-rx` is what reached its RX. The engines in the browser.
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("uart-open"), port: z.string(), on: z.boolean() }),
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("uart-rx"), port: z.string(), bytes: Bytes }),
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
  // Etapa 18.5: the sensors' times, "real" (the bench's measurements, the default in the labs) or
  // "ideal" (everything at once). Sent before "load" and whenever the student switches; the
  // engines in the browser take it, a server emulator ignores it.
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("timing"), mode: z.enum(TIMING_MODES) }),
  /**
   * Etapa 23.2: a part that lives next to the CPU (parts/devices.ts) on these pins (signal → pin),
   * under an id the page chooses. The Uno's and the Pi's engines have them, and since C3.3 the server
   * emulators have some (devices/boards.ts).
   */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("device"),
    id: z.string().check(z.minLength(1), z.maxLength(40)),
    model: z.enum(DEVICE_MODELS),
    pins: z.record(z.string(), Pin),
    options: z.optional(z.record(z.string(), z.number())),
  }),
  /** Etapa 23.2: the page's control of a device: a distance (cm), a key (its index, −1 none). */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("device-input"),
    id: z.string().check(z.minLength(1), z.maxLength(40)),
    values: z.record(z.string(), z.number()),
  }),
  /**
   * Línea T, T1: simulated time per wall-clock time, 0 (paused) or 0.1 to 4. Only for an engine
   * whose `capabilities` said it can.
   */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("pace"),
    rate: z.union([z.literal(0), z.number().check(z.gte(PACE_MIN), z.lte(PACE_MAX))]),
  }),
]);

/** Etapa 18.6: one I²C message as the engine's bus saw it. `at` in simulated ms. */
export const I2cLogEntrySchema = z.strictObject({
  at: z.number(),
  address: z.int().check(z.gte(0), z.lte(0x7f)),
  op: z.enum(["write", "read"]),
  reg: z.nullable(Byte),
  ack: z.boolean(),
  bytes: z.array(Byte),
});

/** Etapa 27.4: one SPI chip-select frame as the emulated bus saw it: its first bytes and how many. */
export const SpiLogEntrySchema = z.strictObject({
  at: z.number(),
  host: z.int(),
  cs: z.int(),
  id: z.nullable(z.string()),
  count: z.int().check(z.nonnegative()),
  out: z.array(Byte),
  in: z.array(Byte),
});

/** Etapa 18.9: what one part spent in one state (power.ts). */
const PowerStateTotalSchema = z.strictObject({ ms: z.number().check(z.nonnegative()), entries: z.int().check(z.nonnegative()) });

/** Etapa 18.9: the power meter's totals so far, in simulated time (power.ts PowerSnapshot). */
export const PowerSnapshotSchema = z.strictObject({
  at: z.number().check(z.nonnegative()),
  parts: z.array(z.strictObject({ key: z.string(), model: z.string(), states: z.record(z.string(), PowerStateTotalSchema) })),
});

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
  // Etapa 18.6: the I²C transactions since the last batch (at most I2C_LOG_BATCH; `dropped` counts
  // the ones left out), for the interface's log.
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("i2c-log"),
    entries: z.array(I2cLogEntrySchema),
    dropped: z.optional(z.int().check(z.nonnegative())),
  }),
  // Etapa 18.9: the power meter, about once a second and when the run ends (engines in the browser).
  z.strictObject({ v: z.literal(PROTOCOL_VERSION), type: z.literal("power"), ...PowerSnapshotSchema.shape }),
  /** Etapa 27.4: the SPI frames of the emulated board, like i2c-log. */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("spi-log"),
    entries: z.array(SpiLogEntrySchema),
    dropped: z.optional(z.int().check(z.nonnegative())),
  }),
  /**
   * Etapa 27.4: a display's changed rectangle (x, y, w, h) of its width × height view, RGB565
   * big-endian in base64. The first message of a run covers the whole view.
   */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("display"),
    id: z.string(),
    width: z.int().check(z.positive(), z.lte(1024)),
    height: z.int().check(z.positive(), z.lte(1024)),
    x: z.int().check(z.nonnegative()),
    y: z.int().check(z.nonnegative()),
    w: z.int().check(z.positive()),
    h: z.int().check(z.positive()),
    rgb565: z.string(),
  }),
  /** Etapa 23.2: a device's state when it changed (parts/devices.ts DeviceState). */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("device"),
    id: z.string(),
    state: z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.array(z.number())])),
  }),
  /**
   * Línea T, T1: what the engine lets the page do with its time (pause it; run it at a rate between
   * min and max, null: it cannot), and whether it reports the UART's format. Sent with `ready`.
   */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("capabilities"),
    pause: z.boolean(),
    rate: z.nullable(z.strictObject({ min: z.number(), max: z.number() })),
    uartConfig: z.boolean(),
  }),
  /** Línea T, T3.5: what the program sent by a port the page opened with `uart-open`. */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("uart-tx"),
    port: z.string(),
    bytes: Bytes,
    at: z.number(),
  }),
  /**
   * Línea T, T3.2: how the program set a serial port, when it did and each time it changes. The real
   * speed, from the divisor: an Uno at Serial.begin(115200) runs at 117 647.
   */
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal("uart-config"),
    port: z.string(),
    baud: z.number().check(z.positive()),
    dataBits: z.int().check(z.gte(5), z.lte(9)),
    parity: z.enum(["none", "even", "odd"]),
    stopBits: z.union([z.literal(1), z.literal(2)]),
    at: z.number(),
  }),
]);

export const I2C_LOG_BATCH = 200;

/** The `type` of each message of a union, from its schemas. */
const typesOf = (options: readonly { readonly shape: { readonly type: { readonly _zod: { readonly def: { readonly values: readonly string[] } } } } }[]): ReadonlySet<string> =>
  new Set(options.flatMap((o) => o.shape.type._zod.def.values));

/** Every message type of version 1, by direction. */
export const CLIENT_TYPES: ReadonlySet<string> = typesOf(ClientMessageSchema._zod.def.options);
export const SERVER_TYPES: ReadonlySet<string> = typesOf(ServerMessageSchema._zod.def.options);

/**
 * Línea T, T0.1: how version 1 grows. A page up to 0.28 ends its session on a type it does not know,
 * so an engine sends a type added later only to a page that announced its feature in `load`
 * (`features`). Every server type added after 0.28 goes here, type → feature, and in FEATURE_OF of
 * apps/runner/firmlab_runner/emulate.py (protocol.test.ts compares them).
 */
export const FEATURE_OF: Readonly<Record<string, string>> = { capabilities: "caps", "uart-config": "uart", "uart-tx": "uart" };

/** What this page announces: every feature it knows. */
export const FEATURES: readonly string[] = [...new Set(Object.values(FEATURE_OF))];

/**
 * Whether this is a well-formed envelope of version 1 with a type this page does not know: a newer
 * server's message, to skip. A known type that does not fit its schema is still an error.
 */
export function isUnknownServerType(message: unknown): boolean {
  if (typeof message !== "object" || message === null) return false;
  const { v, type } = message as { v?: unknown; type?: unknown };
  return v === PROTOCOL_VERSION && typeof type === "string" && !SERVER_TYPES.has(type);
}

export type SpiLogEntry = z.infer<typeof SpiLogEntrySchema>;

/** Etapa 18.9: the `power` message for a snapshot of the meter. */
export const powerMessage = (s: PowerSnapshot): ServerMessage => ({ v: PROTOCOL_VERSION, type: "power", at: s.at, parts: [...s.parts] });
export type I2cLogEntry = z.infer<typeof I2cLogEntrySchema>;

export type UartConfig = Omit<Extract<ServerMessage, { type: "uart-config" }>, "v" | "type">;
export type Capabilities = Pick<Extract<ServerMessage, { type: "capabilities" }>, "pause" | "rate" | "uartConfig">;
/** The `capabilities` message, for a page that announced it understands it. */
export const capabilitiesMessage = (features: readonly string[] | undefined, c: Capabilities): ServerMessage | null =>
  features?.includes("caps") ? { v: PROTOCOL_VERSION, type: "capabilities", ...c } : null;

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
