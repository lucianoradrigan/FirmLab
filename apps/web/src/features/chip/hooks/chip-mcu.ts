import { createContext, useContext } from "react";
import { REFERENCE_MCU } from "@/content/queries";

/**
 * Which microcontroller the chip pages are about (Etapa 13.9). The chip section sets it to the
 * active board's; outside it (the reference reader, the book) it stays the ESP32-S3.
 */
export const ChipMcuContext = createContext<string>(REFERENCE_MCU);

export const useChipMcu = (): string => useContext(ChipMcuContext);
