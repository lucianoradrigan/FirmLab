import { useSuspenseQuery } from "@tanstack/react-query";
import { chipContentQuery } from "@/content/queries";
import { useLocale } from "@/i18n/use-locale";
import { useChipMcu } from "./chip-mcu";

/**
 * A chip's content in the language on screen, from the query cache (suspends on first load): the
 * chip of the section on screen, or the one named.
 */
export function useChipContent(mcu?: string) {
  const current = useChipMcu();
  return useSuspenseQuery(chipContentQuery(useLocale(), mcu ?? current)).data;
}
