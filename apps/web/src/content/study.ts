import type common from "@/locales/en/common.json";
import { TRACKS } from "@/content/tracks";
import { type LessonEntry, resolveLesson, type ResolvedLesson, type TrackId } from "@/domain/lesson";

const lessonsOf = (track: TrackId) => TRACKS.find((item) => item.id === track)?.lessonIds ?? [];

export const STUDY_PATH = "/study";
export const RESOURCES_PATH = "/resources";

interface StudyModule {
  readonly id: keyof (typeof common)["study"]["modules"];
  readonly level: "beginner" | "intermediate" | "advanced";
  readonly lessons: readonly string[];
}

export const STUDY_MODULES: readonly StudyModule[] = [
  { id: "espStart", level: "beginner", lessons: lessonsOf("intro") },
  { id: "unoStart", level: "beginner", lessons: lessonsOf("arduino") },
  { id: "display", level: "intermediate", lessons: lessonsOf("display") },
  { id: "stm32", level: "intermediate", lessons: ["ST-22", "ST-21", "ST-25", "ST-26", "ST-27", "ST-23", "ST-24"] },
  { id: "idf", level: "intermediate", lessons: lessonsOf("idf") },
  { id: "sensors", level: "intermediate", lessons: lessonsOf("sensors") },
  { id: "sound", level: "intermediate", lessons: lessonsOf("sound") },
  { id: "wifi", level: "intermediate", lessons: lessonsOf("wifi") },
  { id: "ble", level: "intermediate", lessons: lessonsOf("ble") },
  { id: "rfid", level: "intermediate", lessons: lessonsOf("rfid") },
  { id: "power", level: "advanced", lessons: lessonsOf("power") },
  { id: "iot", level: "advanced", lessons: lessonsOf("iot") },
  { id: "gateway", level: "advanced", lessons: lessonsOf("rpi") },
];

export const PCB_SEQUENCE = [
  { id: "schematic", unit: "guided-kicad-mini-tutorial-a-hierarchical-sensor-node-schematic" },
  { id: "stackup", unit: "guided-kicad-mini-tutorial-make-the-physical-stackup-explicit" },
  { id: "drc", unit: "guided-kicad-mini-tutorial-enforce-a-real-rule-and-test-that-drc" },
  { id: "gerber", unit: "guided-kicad-mini-tutorial-verified-gerber-drill-and-assembly" },
] as const;

export const DURATIONS: Readonly<Record<string, readonly [number, number]>> = {
  "00": [15, 25],
  "01": [20, 35],
  "02": [30, 45],
  "UNO-01": [15, 25],
  "UNO-02": [25, 40],
  "UNO-03": [25, 40],
  "UNO-04": [25, 40],
  "UNO-05": [25, 40],
  "UNO-06": [25, 40],
  "UNO-07": [30, 45],
  "OBJ-07": [30, 45],
  "ST-27": [30, 45],
  "IOT-10": [20, 35],
  "MOD-01": [45, 75],
  "MOD-02": [30, 45],
  "MOD-03": [30, 45],
  "MOD-04": [180, 360],
  "POT-01": [45, 75],
  "POT-02": [30, 45],
  "POT-03": [45, 75],
  "POT-04": [30, 45],
  "POT-05": [45, 75],
  "POT-06": [45, 60],
  "POT-07": [45, 60],
  "POT-08": [30, 45],
  "POT-09": [45, 60],
  "POT-10": [120, 240],
  "IOT-11": [20, 35],
  "BUS-01": [20, 35],
  "BUS-02": [20, 35],
};

export const PRIOR_LABS: Readonly<Record<string, readonly string[]>> = {
  "01": ["00"],
  "02": ["01"],
  "MOD-01": ["01"],
  "MOD-02": ["MOD-01"],
  "MOD-03": ["MOD-01"],
  "MOD-04": ["MOD-03"],
  "POT-02": ["POT-01"],
  "POT-03": ["POT-01"],
  "POT-05": ["POT-04"],
  "POT-06": ["POT-03"],
  "POT-07": ["POT-01"],
  "POT-09": ["POT-01"],
  "POT-10": ["POT-02", "POT-05", "POT-07"],
  "UNO-02": ["UNO-01"],
  "UNO-03": ["UNO-01"],
  "UNO-04": ["UNO-01"],
  "UNO-05": ["UNO-01"],
  "UNO-06": ["UNO-02"],
  "UNO-07": ["UNO-06"],
  "ST-27": ["ST-26"],
  "IOT-11": ["IOT-10"],
  "BUS-01": ["UNO-06"],
  "BUS-02": ["BUS-01"],
  "ST-23": ["ST-22", "ST-21"],
  "ST-24": ["ST-21"],
  "SEN-02": ["SEN-01"],
  "SEN-03": ["SEN-01"],
  "SEN-04": ["SEN-01"],
  "RPI-25": ["RPI-24"],
};

export const MODES = ["simulation", "emulation", "browserPython", "physical"] as const;
export type StudyMode = (typeof MODES)[number];

export function lessonModes(lesson: Pick<ResolvedLesson, "preview" | "hardware">): StudyMode[] {
  if (lesson.hardware === "real") return ["physical"];
  switch (lesson.preview?.widget) {
    case "led":
    case "st-pwm":
    case "st-uart":
      return ["simulation", "emulation", "physical"];
    case "st-emulated":
    case "uno-run":
    case "uno-parts":
    case "system-run":
    case "power-run":
    case "driver-qemu":
      return ["emulation", "physical"];
    case "pi-run":
      return ["browserPython", "physical"];
    case undefined:
      return ["physical"];
    default:
      return ["simulation", "physical"];
  }
}

export function modesOfEntry(lesson: LessonEntry): StudyMode[] {
  if (lesson.kind === "planned") return [];
  const variants = lesson.variants?.map((variant) => variant.key) ?? [undefined];
  return [...new Set(variants.flatMap((key) => lessonModes(resolveLesson(lesson, key))))];
}

export const moduleFor = (id: string) => STUDY_MODULES.find((item) => item.lessons.includes(id));
