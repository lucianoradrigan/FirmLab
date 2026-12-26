import type { TrackId } from "@/domain/lesson";
import type { Board } from "@/domain/board";
import type { Track } from "@/domain/track";

// The table of contents. Adding a theme = one entry here + a lessons file + one loader below.
// Lesson content itself is code-split per track and loaded on demand (see ./queries.ts).
export const TRACKS: readonly Track[] = [
  {
    id: "intro",
    title: "Intro",
    blurb: "Tools, first program, first circuit",
    color: "--ok",
    lessonIds: ["00", "01", "02"],
  },
  {
    id: "display",
    title: "Display & input",
    blurb: "The 1.9″ screen and buttons",
    color: "--copper",
    lessonIds: ["03", "03b"],
  },
  {
    id: "wifi",
    title: "Wi-Fi",
    blurb: "Scan, join, serve pages, update over the air",
    color: "--w-sda",
    lessonIds: ["W1", "W2", "W3", "W4", "W5"],
    plannedLessonIds: ["W4", "W5"],
  },
  {
    id: "rfid",
    title: "RFID & NFC",
    blurb: "Cards, tags and the 13.56 MHz field",
    color: "--rfid",
    lessonIds: ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"],
  },
  {
    id: "sensors",
    title: "Sensors",
    blurb: "I²C scan, air, motion, compass, an I/O expander and a microSD log, from the block library",
    color: "--w-dc",
    lessonIds: ["SEN-01",  "SEN-02",  "SEN-03",  "SEN-04",  "SEN-05",  "SEN-06"],
  },
  {
    id: "iot",
    title: "IoT",
    blurb: "Wi-Fi, MQTT, protobuf, UDP and TCP, BLE setup, live config and deep sleep, and a sensor network",
    color: "--w-sda",
    lessonIds: ["IOT-01",  "IOT-02",  "IOT-03",  "IOT-04",  "IOT-05",  "IOT-06",  "IOT-07",  "IOT-08",  "IOT-09",  "IOT-10",  "IOT-11",  "BUS-01",  "BUS-02"],
  },
  {
    id: "ble",
    title: "Bluetooth LE",
    blurb: "Listen, pair, control: phones, keyboards, music",
    color: "--ble",
    lessonIds: ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8"],
  },
  {
    id: "sound",
    title: "Sound",
    blurb: "Hear, measure, clap, record, see pitch, play",
    color: "--sound",
    lessonIds: ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"],
  },
  {
    id: "stm32",
    title: "STM32 timers & UART",
    blurb: "HAL labs from the course handbook, on the NUCLEO-G474RE",
    color: "--copper",
    lessonIds: ["ST-21", "ST-22", "ST-23", "ST-24", "ST-25", "ST-26", "ST-27"],
  },
  {
    id: "idf",
    title: "ESP-IDF in C",
    blurb: "Interrupts, ADC, SPI, timers, UART and NVS, from the course handbook",
    color: "--w-cs",
    lessonIds: ["ESP-21", "ESP-22", "ESP-23", "ESP-24", "ESP-25", "ESP-26", "FOC-01"],
  },
  {
    id: "power",
    title: "Module and power",
    blurb: "The bare module, a sensor as a chip, batteries, safe charging and low power",
    color: "--copper",
    lessonIds: ["MOD-01", "MOD-02", "MOD-03", "MOD-04", "POT-01", "POT-02", "POT-03", "POT-04", "POT-05", "POT-06", "POT-07", "POT-08", "POT-09", "POT-10"],
  },
  {
    id: "rpi",
    title: "Raspberry Pi gateway",
    blurb: "Linux timing, SPI and I2C sensors, framing, SQLite, spectra and CAN, in Python",
    color: "--w-dc",
    lessonIds: ["RPI-21", "RPI-22", "RPI-23", "RPI-24", "RPI-25", "RPI-26", "RPI-27", "RPI-28", "RPI-GW", "RPI-BME"],
  },
  {
    id: "arduino",
    title: "Arduino Uno",
    blurb: "Blink, serial commands, PWM, a button and the ADC on the ATmega328P",
    color: "--ok",
    lessonIds: ["UNO-01", "UNO-02", "UNO-03", "UNO-04", "UNO-05", "UNO-06", "UNO-07", "OBJ-01", "OBJ-02", "OBJ-03", "OBJ-04", "OBJ-05", "OBJ-06", "OBJ-07", "SYS-01", "SYS-02", "SYS-03", "SYS-04", "SYS-05", "SYS-06", "SYS-07", "SYS-08", "SYS-09", "SYS-10", "SYS-11", "SYS-12", "SYS-13"],
  },
];

/** The tracks a board shows, in the order its pack lists them. */
export const tracksFor = (board: Board): readonly Track[] =>
  board.tracks.flatMap((id) => TRACKS.filter((t) => t.id === id));

/** The board a track's lessons are drawn on: the chosen one if it has the track, else the first that does. */
export const boardForTrack = (track: TrackId, chosen: Board, boards: Iterable<Board>): Board =>
  chosen.tracks.includes(track) ? chosen : ([...boards].find((b) => b.tracks.includes(track)) ?? chosen);

export const DEFAULT_LESSON_ID = "00";

export const findTrack = (id: string) => TRACKS.find((t) => t.id === id);

/** The track a lesson id belongs to, or undefined for an unknown id. */
export const trackOfLesson = (lessonId: string): TrackId | undefined =>
  TRACKS.find((t) => t.lessonIds.includes(lessonId))?.id;
