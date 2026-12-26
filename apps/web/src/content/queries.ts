import { queryOptions } from "@tanstack/react-query";
import type { LessonEntry, TrackId } from "@/domain/lesson";
import type { Locale } from "@/i18n/locales";
import { localize } from "./localize";
import { CHIP_TEXT, LESSON_TEXT } from "./text-policies";

type LessonLoader = () => Promise<readonly LessonEntry[]>;

// One chunk per track: opening a Wi-Fi lesson never downloads the sound track's text.
const LOADERS: Partial<Record<TrackId, LessonLoader>> = {
  intro: () => import("./lessons/intro").then((m) => m.introLessons),
  display: () => import("./lessons/display").then((m) => m.displayLessons),
  wifi: () => import("./lessons/wifi").then((m) => m.wifiLessons),
  rfid: () => import("./lessons/rfid").then((m) => m.rfidLessons),
  sensors: () => import("./lessons/sensors").then((m) => m.sensorLessons),
  iot: () => import("./lessons/iot").then((m) => m.iotLessons),
  ble: () => import("./lessons/ble").then((m) => m.bleLessons),
  sound: () => import("./lessons/sound").then((m) => m.soundLessons),
  stm32: () => import("./lessons/stm32").then((m) => m.stm32Lessons),
  idf: () => import("./lessons/idf").then((m) => m.idfLessons),
  power: () => import("./lessons/power").then((m) => m.powerLessons),
  rpi: () => import("./lessons/rpi").then((m) => m.rpiLessons),
  arduino: () => import("./lessons/arduino").then((m) => m.arduinoLessons),
};

/**
 * A track's lessons in one language: the English source with that language's text laid over it
 * (src/locales/<locale>/content/lessons/<track>.json). Bundled content never changes: static.
 */
export const trackLessonsQuery = (track: TrackId, locale: Locale) =>
  queryOptions({
    queryKey: ["content", "lessons", track, locale] as const,
    queryFn: async () => {
      const lessons = (await LOADERS[track]?.()) ?? [];
      return localize(lessons, locale, `lessons/${track}`, LESSON_TEXT);
    },
    staleTime: "static",
    gcTime: Infinity,
  });

/** The ESP32-S3: the chip of the reference reader and the book, and the default chip. */
export const REFERENCE_MCU = "esp32s3";

/** A microcontroller's chip overlay: "chip" for the ESP32-S3 (the first), "chip-<mcu>" for the rest. */
export const chipOverlayName = (mcu: string): string => (mcu === REFERENCE_MCU ? "chip" : `chip-${mcu}`);

/**
 * One microcontroller's chip pages (blocks, pins, memory, clocks, power) in one language, as one
 * lazy chunk with its overlay (src/locales/<locale>/content/chip[-<mcu>].json) laid over it.
 */
export const chipContentQuery = (locale: Locale, mcu: string = REFERENCE_MCU) =>
  queryOptions({
    queryKey: ["content", "chip", mcu, locale] as const,
    queryFn: async () => {
      const { chipFor } = await import("./chip");
      return localize(chipFor(mcu), locale, chipOverlayName(mcu), CHIP_TEXT);
    },
    staleTime: "static",
    gcTime: Infinity,
  });
