// Línea T, T2b.5: an RGB LED, three LEDs in one package that share a leg. With a common cathode the
// shared leg goes to GND and a high pin lights its colour; with a common anode it goes to the supply
// and it is the low pin that lights: the same program shows the opposite colour.
import type { PinState } from "../types.ts";
import type { Rgb } from "./ws2812.ts";
import { dutyOf } from "./pins.ts";

export type RgbCommon = "cathode" | "anode";
export const RGB_CHANNELS = ["R", "G", "B"] as const;

/** How lit a channel is, 0…1, from its pin's mean level (null: the pin does not drive it). */
export const channelLight = (duty: number | null, common: RgbCommon): number => (duty === null ? 0 : common === "anode" ? 1 - duty : duty);

const drives = (s: PinState | undefined): boolean => s?.kind === "digital" || s?.kind === "pwm";

/** The colour it shows, 0…255 per channel. */
export function rgbFromPins(pins: Readonly<Partial<Record<"R" | "G" | "B", PinState>>>, common: RgbCommon = "cathode"): Rgb {
  const of = (c: "R" | "G" | "B") => Math.round(channelLight(drives(pins[c]) ? dutyOf(pins[c]) : null, common) * 255);
  return { r: of("R"), g: of("G"), b: of("B") };
}
