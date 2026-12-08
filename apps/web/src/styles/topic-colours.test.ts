import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TUTORIAL_GROUPS } from "@/content/pcb-tutorials";

// Read as text: vitest does not process CSS, so a `?raw` import comes back empty.
const tokens = readFileSync(resolve(__dirname, "tokens.css"), "utf8");

// Etapa 15.2: the PCB topic colours meet WCAG AA in both themes and stay apart for colour-blind
// readers. Read straight from tokens.css, so a changed value is checked as it ships.

/** The light theme (:root), the dark one pinned ([data-theme="dark"]) and the one that follows the system. */
function themes(): Record<"light" | "dark" | "system-dark", Map<string, string>> {
  const block = (start: number) => {
    let depth = 0;
    let i = tokens.indexOf("{", start);
    const open = i;
    for (; i < tokens.length; i++) {
      if (tokens[i] === "{") depth++;
      if (tokens[i] === "}" && --depth === 0) break;
    }
    const vars = new Map<string, string>();
    for (const m of tokens.slice(open, i).matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
      const [, name, value] = m;
      if (name && value) vars.set(name, value);
    }
    return vars;
  };
  return {
    light: block(tokens.indexOf(":root {")),
    dark: block(tokens.indexOf(':root[data-theme="dark"]')),
    "system-dark": block(tokens.indexOf(':root:not([data-theme="light"])')),
  };
}

const channel = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linear = (hex: string): [number, number, number] => [
  channel(Number.parseInt(hex.slice(1, 3), 16) / 255),
  channel(Number.parseInt(hex.slice(3, 5), 16) / 255),
  channel(Number.parseInt(hex.slice(5, 7), 16) / 255),
];
const luminance = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** The WCAG 2 contrast ratio of two colours. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(linear(a)), luminance(linear(b))].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

// Colour-vision deficiency, Machado et al. (2009), severity 1, in linear RGB.
const CVD: Record<string, readonly (readonly [number, number, number])[]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.1476],
    [0.004733, 0.691367, 0.3039],
  ],
};

const lab = ([r, g, b]: [number, number, number]): [number, number, number] => {
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const simulate = (hex: string, m: readonly (readonly [number, number, number])[]): [number, number, number] => {
  const c = linear(hex);
  const row = (i: number) => {
    const r = m[i] ?? [0, 0, 0];
    return Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2]));
  };
  return [row(0), row(1), row(2)];
};
const distance = (a: [number, number, number], b: [number, number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The smallest CIE76 ΔE between two topics, as each deficiency sees them. Below ~8 they blur. */
const MIN_DELTA_E = 8;

describe("the PCB topic colours (Etapa 15.2)", () => {
  for (const [theme, vars] of Object.entries(themes())) {
    const get = (name: string) => {
      const v = vars.get(name);
      if (!v) throw new Error(`${theme}: no ${name}`);
      return v;
    };
    it(`meet AA in the ${theme} theme: text 4.5:1, borders and icons 3:1`, () => {
      for (const g of TUTORIAL_GROUPS) {
        for (const ground of [get("--bg"), get("--surface"), get(`--topic-${g}-soft`)]) {
          expect(contrast(get(`--topic-${g}-ink`), ground), `${g} ink`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(get(`--topic-${g}`), ground), `${g} colour`).toBeGreaterThanOrEqual(3);
        }
      }
    });

    it(`stay apart for colour-blind readers in the ${theme} theme`, () => {
      for (const [kind, m] of Object.entries(CVD)) {
        for (const [i, a] of TUTORIAL_GROUPS.entries()) {
          for (const b of TUTORIAL_GROUPS.slice(i + 1)) {
            const d = distance(lab(simulate(get(`--topic-${a}`), m)), lab(simulate(get(`--topic-${b}`), m)));
            expect(d, `${kind}: ${a} / ${b}`).toBeGreaterThanOrEqual(MIN_DELTA_E);
          }
        }
      }
    });
  }
});
