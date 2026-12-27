import { PCB_COURSE } from "./tutorials";

/**
 * The case of «Find the fault» (P8.6) that a handbook unit explains: "m04" for the fourth failure mode,
 * "c02" for the second diagnosis case. Null for any other unit. faults.test.ts checks it against cases.json.
 */
export function faultOfUnit(course: string, unit: string): string | null {
  if (course !== PCB_COURSE) return null;
  const n = /^(?:case-([1-8])|([1-9]|1[0-5]))-/.exec(unit);
  if (!n) return null;
  return n[1] ? `c0${n[1]}` : `m${(n[2] ?? "").padStart(2, "0")}`;
}
