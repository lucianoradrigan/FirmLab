import * as z from "zod/mini";

// The communication protocols the course's blocks speak (packs/protocols/<id>/protocol.json): the
// buses to the sensors (I²C, SPI), the radios (Wi-Fi, BLE), the transports (UDP, TCP, MQTT) and
// the message formats (protobuf, JSON, CSV). Each entry is a reference card: what it is, the
// standard its facts come from, the ideas a student has to get right, the usual mistakes, and
// where the course uses it (the blocks of packs/blocks, the labs, the simulated network).

/** Where it sits: a wire bus to a part, a radio link, a transport, an application protocol, a format. */
export const PROTOCOL_LAYERS = ["bus", "radio", "transport", "application", "format"] as const;

/**
 * Where it can be tried without the board: the browser's simulated network (Etapa 16.6), the Pis'
 * Python in the browser (Pyodide, with the fake smbus2 and paho), the Uno emulator against the
 * sensor models, a test compiled on the host, or pytest.
 */
export const PROTOCOL_ENGINES = ["browser-network", "pyodide", "avr8js", "host-c", "pytest"] as const;

const Text = z.string().check(z.minLength(1));
const Id = z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/));
const I18n = z.strictObject({ en: Text, es: Text });
const I18nList = z.strictObject({ en: z.array(Text).check(z.minLength(1)), es: z.array(Text).check(z.minLength(1)) });

export const ProtocolPackSchema = z.strictObject({
  $schema: z.optional(z.string()),
  id: Id,
  name: I18n,
  /** One sentence: what it is for. */
  summary: I18n,
  layer: z.enum(PROTOCOL_LAYERS),
  /** The document its facts come from, and where in it. */
  standard: z.strictObject({
    title: Text,
    url: z.url(),
    cite: z.array(z.strictObject({ what: Text, where: Text })).check(z.minLength(1)),
  }),
  /** The ports it uses by default, if any (the course's blocks use these). */
  ports: z.optional(z.array(z.strictObject({ number: z.int().check(z.minimum(1), z.maximum(65535)), over: z.enum(["tcp", "udp"]), note: I18n }))),
  /** Short facts with a value: header size, speeds, sizes measured with the course's codec. */
  facts: z.array(z.strictObject({ label: I18n, value: I18n })).check(z.minLength(1)),
  /** The ideas a student has to get right. */
  concepts: I18nList,
  /** The usual mistakes and how they show. */
  pitfalls: I18nList,
  /** Blocks of the library that implement or use it (packs/blocks/<id>). */
  blocks: z.array(Id),
  /** Labs where it is used (lesson ids: "IOT-02"). */
  labs: z.array(z.string().check(z.regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/))),
  /** Other protocols it runs on or next to. */
  related: z.array(Id),
  /** The block of the chip atlas that explains its hardware, when there is one (/datasheet/blocks/<id>). */
  chipBlock: z.optional(Id),
  simulation: z.strictObject({ engines: z.array(z.enum(PROTOCOL_ENGINES)), note: I18n }),
});

export type ProtocolPack = z.infer<typeof ProtocolPackSchema>;
