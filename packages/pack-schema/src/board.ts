import * as z from "zod/mini";
import { MODEL_FRAMES, PROCEDURAL_MODELS, TRACK_IDS } from "./constants.ts";
import { UsageRuleSchema } from "./usage.ts";

/**
 * Una fila de pines de la placa, en el orden del dibujo (de arriba abajo). Varios headers del mismo
 * lado se dibujan seguidos, en el orden del pack (en la Nucleo: CN6 y luego CN8).
 */
export const HeaderSchema = z.strictObject({
  /** Nombre en la serigrafía o el manual ("J1", "CN7"). */
  id: z.string().check(z.minLength(1)),
  /** Lado físico. Las lecciones nombran los pines por lado. */
  side: z.enum(["L", "R"]),
  /** Nombres de pin: GPIO ("4", "PA6") o función fija ("3V3", "GND", "RST"). */
  pins: z.array(z.string().check(z.minLength(1))).check(z.minLength(1)),
  /** Línea P: el número impreso de cada pin, cuando no es su posición en la fila (los pads de un módulo). */
  numbers: z.optional(z.array(z.string())),
}).check(z.refine((h) => !h.numbers || h.numbers.length === h.pins.length, "numbers: one per pin"));

/** Una pieza de la placa que el explorador 3D señala, y qué lecciones la usan. */
export const BoardPartSchema = z.strictObject({
  id: z.string().check(z.minLength(1)),
  /** Ilustración de la biblioteca de piezas (PartName de apps/web). */
  icon: z.string(),
  /** Lado del modelo en el que va su etiqueta, en pantallas anchas. */
  side: z.enum(["left", "right"]),
  uses: UsageRuleSchema,
  /**
   * Dónde apunta la línea de su etiqueta en el modelo 3D, en mm: x a lo largo de la placa desde su
   * centro, y hacia arriba desde la cara superior, z a lo ancho. Sin ancla, la pieza no tiene
   * etiqueta en el 3D.
   */
  anchor: z.optional(z.tuple([z.number(), z.number(), z.number()])),
});

export const DatasheetSchema = z.strictObject({
  title: z.string(),
  url: z.url(),
  /** Quién publica el documento y en qué condiciones lo enlazamos o lo incluimos. */
  license: z.string(),
  /** Códigos de documento que usan las citas del contenido curado ("C", "T"…). */
  refDocs: z.optional(z.array(z.string())),
});

const Support = z.enum(["ok", "partial", "blocks", "missing"]);

export const BoardPackSchema = z.strictObject({
  $schema: z.optional(z.string()),
  id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/)),
  name: z.string(),
  vendor: z.string(),
  /** Textos cortos de identidad (nombres propios, sin traducir) para la portada y el pinout. */
  display: z.strictObject({
    /** "ESP32-S3 DevKitC", "NUCLEO-G474RE". */
    short: z.string(),
    /** Chip y variante: "ESP32-S3 · N16R8". */
    variant: z.string(),
    /** Familia, en el título de la portada: "ESP32". */
    family: z.string(),
  }),
  /** Placa de desarrollo oficial o PCB propia (basada en un MCU con pack). */
  type: z._default(z.enum(["devboard", "custom", "module"]), "devboard"),
  /** Medidas de la PCB en mm: escala del modelo 3D genérico y de la miniatura. */
  dimensions: z.optional(
    z.strictObject({ width: z.number().check(z.positive()), height: z.number().check(z.positive()) }),
  ),
  /** Foto o dibujo de la cara superior, con su licencia. Sin ella, la galería dibuja la placa. */
  image: z.optional(z.strictObject({ src: z.string(), license: z.string() })),
  /** Pistas del curso que se muestran con esta placa, en orden. */
  tracks: z.array(z.enum(TRACK_IDS)),
  /**
   * Línea P, P4.2: la placa con el mismo chip y la misma memoria cuyos labs, firmware y emulador
   * sirven tal cual (el módulo suelto y la DevKitC que lo lleva). Sin pistas propias: su página lo dice.
   */
  runsAs: z.optional(z.string()),
  /** Id del pack de microcontrolador (packs/mcus/<mcu>). */
  mcu: z.string(),
  headers: z.array(HeaderSchema).check(z.minLength(1)),
  /** Etiqueta visible de un pin cuando difiere de su nombre ("43" → "TX 43"). */
  pinLabels: z.record(z.string(), z.string()),
  /**
   * Etapa 13.6: el nombre que usa el código para un pin cuando difiere de su etiqueta (en un kit, el
   * de su primer conector en pins.csv: el PB5 del Uno es D13, aunque el ICSP lo rotule SCK).
   */
  codeNames: z.optional(z.record(z.string(), z.string())),
  /** Clasificación para colorear el pinout. Los pines no listados son "safe". */
  pinClasses: z.strictObject({
    power: z.array(z.string()),
    gnd: z.array(z.string()),
    /** Strapping, USB, PSRAM, UART de consola, reset: usables, pero mejor no tocarlos. */
    avoid: z.array(z.string()),
  }),
  parts: z.array(BoardPartSchema),
  /**
   * Etapa 13.6: tensión lógica de sus pines de E/S en V (3.3 en ESP32-S3, STM32 y Raspberry Pi; 5 en
   * el Uno). Los proyectos la comparan con la de cada pieza y con la de la otra placa de un enlace.
   * Sin ella, esas comprobaciones quedan «por verificar».
   */
  logicVolts: z.optional(z.number().check(z.positive())),
  model3d: z.union([
    z.strictObject({
      src: z.string(),
      frame: z.optional(z.enum(MODEL_FRAMES)),
      /** A lighter model in the same frame, shown when `src` does not load. */
      fallback: z.optional(z.string()),
      /**
       * Etapa 20.7: a light version of `src` (fewer triangles, the same frame, anchors and named
       * parts), drawn in the basic 3D quality: a machine that draws in software.
       */
      lite: z.optional(z.string()),
    }),
    z.strictObject({ procedural: z.enum(PROCEDURAL_MODELS) }),
  ]),
  datasheets: z.array(DatasheetSchema),
  simulation: z.strictObject({
    behavioral: z.boolean(),
    emulator: z.optional(
      z.strictObject({
        engine: z.string(),
        /** Estado verificado de cada periférico en el emulador (docs/spikes). */
        peripherals: z.record(z.string(), Support),
        notes: z.optional(z.string()),
      }),
    ),
  }),
  toolchains: z.array(z.string()),
  firmware: z.optional(
    z.strictObject({
      /** Pack de firmware (packs/firmware/<pack>) y placa de PlatformIO. */
      pack: z.string(),
      platformioBoard: z.optional(z.string()),
    }),
  ),
});

export type BoardPack = z.infer<typeof BoardPackSchema>;
export type BoardHeader = z.infer<typeof HeaderSchema>;
export type BoardPart = z.infer<typeof BoardPartSchema>;
export type Datasheet = z.infer<typeof DatasheetSchema>;
