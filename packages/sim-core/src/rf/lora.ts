// Línea T, T4.3: a LoRa packet's time on the air and sensitivity (RFM95/96/97/98(W) datasheet V1.0,
// 4.1.1.7 and table 56). SF and bandwidth only make sense here: Wi-Fi and BLE fix theirs by mode.

export type SpreadingFactor = 7 | 8 | 9 | 10 | 11 | 12;
export type LoraBandwidth = 125_000 | 250_000 | 500_000;
export interface LoraMode {
  readonly sf: SpreadingFactor;
  readonly bandwidthHz: LoraBandwidth;
  /** The coding rate 4/5 to 4/8, by its denominator. */
  readonly cr: 5 | 6 | 7 | 8;
}
export const LORA_PREAMBLE = 8;
export const SPREADING_FACTORS: readonly SpreadingFactor[] = [7, 8, 9, 10, 11, 12];
export const LORA_BANDWIDTHS: readonly LoraBandwidth[] = [125_000, 250_000, 500_000];

export const symbolUs = (m: Pick<LoraMode, "sf" | "bandwidthHz">): number => (2 ** m.sf / m.bandwidthHz) * 1e6;

/** Explicit header, CRC on, and the low data rate optimisation when a symbol is over 16 ms. */
export function loraAirtimeUs(m: LoraMode, bytes: number): number {
  const t = symbolUs(m);
  const slow = t > 16_000 ? 1 : 0;
  const payload = 8 + Math.max(0, Math.ceil((8 * bytes - 4 * m.sf + 44) / (4 * (m.sf - 2 * slow)))) * m.cr;
  return (LORA_PREAMBLE + 4.25 + payload) * t;
}

/** Table 56, higher bands, LNA boost, typical, at 1 % PER with 64 bytes; null where it says TBC. */
const SENSITIVITY: Readonly<Record<LoraBandwidth, Readonly<Record<SpreadingFactor, number | null>>>> = {
  125_000: { 7: -123, 8: -126, 9: -129, 10: -132, 11: -133, 12: -136 },
  250_000: { 7: -120, 8: -123, 9: -125, 10: -128, 11: -130, 12: -133 },
  500_000: { 7: -116, 8: -119, 9: -122, 10: -125, 11: null, 12: null },
};
export const loraSensitivity = (m: Pick<LoraMode, "sf" | "bandwidthHz">): number | null => SENSITIVITY[m.bandwidthHz][m.sf];
