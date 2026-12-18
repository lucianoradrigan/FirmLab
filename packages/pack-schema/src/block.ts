import * as z from "zod/mini";
import { SIGNAL_NEEDS, SIM_ENGINES } from "./module.ts";
import { BlockVariantSchema } from "./variants.ts";
import { NivelSchema } from "./nivel.ts";

// Etapa 16.2: a block (packs/blocks/<id>/block.json) is a reusable piece of code, isolated and
// commented to teach: an ESP-IDF component (C) or a Python module. It never fixes a pin: the
// pins it needs are parameters, listed here so a project can ask for them and check them with
// the wiring rules of Etapa 13. Its provenance and licence travel with it.

/** What the code is: an ESP-IDF component in C, a Python module, or a configuration file. */
export const BLOCK_LANGUAGES = ["c-esp-idf", "python", "config"] as const;

/** What the block does, for the library's filters. */
export const BLOCK_KINDS = ["bus", "sensor", "storage", "network", "data", "power", "broker"] as const;

/** How it talks to the outside: the board buses of a part, plus the network ones. */
export const BLOCK_BUSES = ["i2c", "spi", "gpio", "wifi", "mqtt", "udp", "tcp", "ble", "espnow", "nvs", "sd", "rtc"] as const;

/**
 * Engines where the block can be tried: the part engines (a driver against the sensor models),
 * the browser's simulated network (Etapa 16.6), and the plain Python test run.
 */
export const BLOCK_ENGINES = [...SIM_ENGINES, "browser-network", "pytest", "host-c"] as const;

const Text = z.string().check(z.minLength(1));
const Id = z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/));
const I18n = z.strictObject({ en: Text, es: Text });
/** An exact version (no ranges): "5.5.5", "2.1.0", "3.13". */
const Exact = z.string().check(z.regex(/^\d+(\.\d+)*([.-][0-9A-Za-z.-]+)?$/));
const RelPath = z.string().check(z.regex(/^[A-Za-z0-9_][A-Za-z0-9_./-]*$/));

export const BlockPackSchema = z.strictObject({
  /** Etapa 24.1: the section that shows it (absent: Universidad). */
  nivel: z.optional(NivelSchema),
  $schema: z.optional(z.string()),
  id: Id,
  name: I18n,
  /** One sentence: what it does. */
  summary: I18n,
  language: z.enum(BLOCK_LANGUAGES),
  kind: z.enum(BLOCK_KINDS),
  /** Board packs it is written for (packs/boards/<id>). */
  boards: z.array(Id).check(z.minLength(1)),
  /** Outside code it needs, each at an exact version. */
  dependencies: z.array(
    z.strictObject({
      name: Text,
      version: Exact,
      /** esp-idf: a component of the framework; pypi: a Python package; stdlib: Python's own; image: a container image. */
      source: z.enum(["esp-idf", "pypi", "stdlib", "image"]),
      /** Only the tests' fakes stand in for it (paho, bleak): the block runs without it in the browser. */
      optional: z.optional(z.boolean()),
    }),
  ),
  /** Other blocks it includes: the only cross-dependencies allowed. */
  blocks: z.array(Id),
  /** Blocks only its example uses (Wi-Fi before MQTT): not a dependency of the block's own code. */
  exampleBlocks: z.optional(z.array(Id)),
  buses: z.array(z.enum(BLOCK_BUSES)),
  /** The pins it receives as parameters (never fixed), with what each needs from the board. */
  pins: z.array(z.strictObject({ param: Text, needs: z.enum(SIGNAL_NEEDS), note: z.optional(Text) })),
  /** What a student learns from reading and using it. */
  teaches: z.strictObject({ en: z.array(Text).check(z.minLength(1)), es: z.array(Text).check(z.minLength(1)) }),
  provenance: z.strictObject({
    /** adapted: rewritten from another repository; own: written for FirmLab; third-party: kept as published. */
    origin: z.enum(["adapted", "own", "third-party"]),
    /** Where it comes from: a repository and the files read. */
    from: z.optional(Text),
    author: z.optional(Text),
    license: Text,
    /** pending: the licence still has to be confirmed before publishing (THIRD_PARTY_NOTICES.md). */
    status: z.enum(["ok", "pending"]),
    /** Third-party material inside the block, each with its own licence. */
    includes: z.optional(z.array(z.strictObject({ what: Text, license: Text, source: Text, version: Text }))),
  }),
  /** Parts of the catalogue it drives (packs/components/<id>). */
  sensors: z.array(Id),
  simulation: z.strictObject({ engines: z.array(z.enum(BLOCK_ENGINES)), note: z.optional(Text) }),
  /** The files a project receives when the block is added, relative to the block folder. */
  files: z.array(RelPath).check(z.minLength(1)),
  /** The smallest program that uses it. */
  example: RelPath,
  /** How it is checked: a build for the ESP32-S3, pytest, or a test compiled on the host. */
  test: z.strictObject({ kind: z.enum(["build-esp32s3", "pytest", "host-c", "none"]), path: z.optional(RelPath) }),
  /**
   * Etapa 22: los frameworks donde se usa, con el lab que lo hace. Opcional: sin la lista, el bloque
   * vale solo para su lenguaje (`language`), como antes.
   */
  variants: z.optional(z.array(BlockVariantSchema)),
});

export type BlockPack = z.infer<typeof BlockPackSchema>;
