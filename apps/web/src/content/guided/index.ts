import type { GuidedStep } from "@/domain/guided";
import { BLOCK_LAB_STEPS } from "./block-labs";
import { ESP32_HELLO, RPI_21, RPI_22, ST_21, UNO_01 } from "./first-labs";
import { LINE_LAB_STEPS } from "./line-labs";
import { OBJECT_LAB_STEPS } from "./object-labs";
import { FOC_STEPS } from "./foc";
import { PI_LAB_STEPS } from "./pi-labs";
import { POWER_LAB_STEPS } from "./power-labs";
import { RFID_LAB_STEPS } from "./rfid-labs";
import { RUN_LAB_STEPS } from "./run-labs";
import { SYSTEM_LAB_STEPS } from "./system-labs";

/**
 * The labs written step by step for the guided model (Etapa 13.5), by lesson id: the one place
 * that says which ones are, so Labs can count them without loading every lesson.
 */
export const GUIDED: Readonly<Record<string, readonly GuidedStep[]>> = {
  "UNO-01": UNO_01,
  "01": ESP32_HELLO,
  "ST-21": ST_21,
  "RPI-21": RPI_21,
  "RPI-22": RPI_22,
  ...BLOCK_LAB_STEPS,
  ...OBJECT_LAB_STEPS,
  ...SYSTEM_LAB_STEPS,
  "FOC-01": FOC_STEPS,
  ...LINE_LAB_STEPS,
  ...RUN_LAB_STEPS,
  ...PI_LAB_STEPS,
  ...POWER_LAB_STEPS,
  ...RFID_LAB_STEPS,
};

export const GUIDED_IDS: ReadonlySet<string> = new Set(Object.keys(GUIDED));
