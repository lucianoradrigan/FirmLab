// A few handbook titles keep a little TeX from their LaTeX ("The 0-\Omega resistor", "I^2C"): the
// unit ids are built from those titles, so they stay as converted; this shows them as text.

const SYMBOLS: Readonly<Record<string, string>> = {
  Omega: "Ω",
  mu: "µ",
  times: "×",
  pm: "±",
  circ: "°",
  degree: "°",
  approx: "≈",
  le: "≤",
  ge: "≥",
  Delta: "Δ",
};
const SUPERSCRIPT: Readonly<Record<string, string>> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", n: "ⁿ" };

export function texTitle(title: string): string {
  return title
    .replace(/\\([A-Za-z]+)/g, (whole, name: string) => SYMBOLS[name] ?? whole)
    .replace(/\^\{?([0-3n])\}?/g, (_, d: string) => SUPERSCRIPT[d] ?? d)
    .replace(/\\,/g, " ");
}
