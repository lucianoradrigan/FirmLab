// Etapa 28.1.2: a resistor's colour bands from its value (IEC 60062, four bands): two digits, the
// multiplier and the tolerance (gold, 5 %). The bench paints them on the model for any value, so the
// colour code it shows is the one the student must learn.

export const BAND_COLORS = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"] as const;
export type BandColor = (typeof BAND_COLORS)[number] | "gold" | "silver";

/** The colours of a resistor's four bands; null when the value has no two-digit code (0 Ω, < 1 Ω). */
export function bandsOf(ohms: number): readonly [BandColor, BandColor, BandColor, BandColor] | null {
  if (!Number.isFinite(ohms) || ohms < 1) return null;
  let exp = Math.floor(Math.log10(ohms)) - 1;
  let digits = Math.round(ohms / 10 ** exp);
  if (digits >= 100) {
    digits = Math.round(digits / 10);
    exp += 1;
  }
  if (exp < -2 || exp > 9) return null;
  const mult: BandColor = exp === -1 ? "gold" : exp === -2 ? "silver" : BAND_COLORS[exp]!;
  return [BAND_COLORS[Math.floor(digits / 10)]!, BAND_COLORS[digits % 10]!, mult, "gold"];
}

/** Each band's colour as the scene paints it (sRGB). */
export const BAND_HEX: Readonly<Record<BandColor, string>> = {
  black: "#1b1b1b",
  brown: "#6b3a1e",
  red: "#c8241c",
  orange: "#ef7d1a",
  yellow: "#f2cf1d",
  green: "#2f9e44",
  blue: "#2b62c4",
  violet: "#7b3fb8",
  grey: "#8a8a8a",
  white: "#f4f4f4",
  gold: "#c99a2e",
  silver: "#b8bcc2",
};

/** «220 Ω», «4,7 kΩ», «10 kΩ». */
export function ohmsText(ohms: number, lang: string): string {
  const f = (v: number) => v.toLocaleString(lang, { maximumFractionDigits: 2 });
  if (ohms >= 1e6) return `${f(ohms / 1e6)} MΩ`;
  if (ohms >= 1e3) return `${f(ohms / 1e3)} kΩ`;
  return `${f(ohms)} Ω`;
}
