import type { TFunction } from "i18next";

/**
 * Keys built from data (a calculator's field id, a KiCad violation type): not checkable by the
 * typed catalogue, so pcb-catalogue.test.ts checks every one of them exists in en and es instead.
 */
export const dynamicT = (t: TFunction<"pcb">) => t as unknown as (key: string, options?: Record<string, unknown>) => string;
