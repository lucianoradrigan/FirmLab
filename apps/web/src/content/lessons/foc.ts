import type { LessonEntry } from "@/domain/lesson";
import { GUIDED } from "@/content/guided";

// Línea T, T2d.2: field-oriented control in C (packs/wasm-labs/foc), compiled to WebAssembly against
// the modelled motor of packages/sim-core/src/systems/foc-motor.ts. No board is emulated.

export const FOC_LESSON: LessonEntry = {
  kind: "lesson",
  id: "FOC-01",
  track: "idf",
  title: "FOC step by step",
  status: "your algorithm, modelled hardware · runs in the browser (WebAssembly), not yet run on a board",
  heading: "Field-oriented control of a gimbal motor",
  goal: "Turn three phase currents into two numbers with Clarke and Park, close the current loop at 10 kHz, and make a brushless motor go to an angle and stay there.",
  goalLine: "torque = 1.5 × 7 pole pairs × 8 mWb × iq = 84 mN·m per ampere",
  learn: ["Clarke and Park", "a current loop inside a speed loop inside a position loop", "electrical and mechanical angle", "aligning the sensor"],
  usb: false,
  pins: [],
  cmd: "make wasm-drivers",
  preview: { widget: "system-run" },
  code: "FOC-01",
  guided: GUIDED["FOC-01"],
  steps: ["Read foc.c: four short transforms and a PI.", "Run it: it aligns and goes to 90°.", "Push the shaft and watch iq.", "Spoil the alignment little by little."],
  note: "Your algorithm, modelled hardware: no board runs it here. On a real motor, set the supply's current limit before the first turn, fix the motor, keep hands and cables away from it, and have a switch that cuts the power and not only the signal. The motor's figures are illustrative.",
};
