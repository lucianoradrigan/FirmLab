import type { TFunction } from "i18next";

/** Keys built from data (a choice, a finding): circuits-catalogue.test.ts checks that each one exists. */
export const dynamicT = (t: TFunction<"circuits">) => t as unknown as (key: string, options?: Record<string, unknown>) => string;
