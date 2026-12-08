// The platform's name, in one place. The name is a proper noun: it is the same in every
// language and reaches interface text as the {{brand}} variable (i18n/i18n.ts). The subtitle and
// the description are translated: common.json → brand.subtitle, brand.description.
// vite.config.ts reads this file too (page <title>, meta description, PWA manifest), so it must
// stay plain data with no imports.

export const BRAND = {
  /** The full name: header, page titles, manifest. */
  name: "Embedded IA",
  /** Under 12 characters, for a phone's home screen. */
  shortName: "Embedded IA",
  /** The name drawn as a word mark: the second word in the accent colour. */
  wordmark: ["Embedded", "IA"],
  /** English subtitle and description, for the places i18n does not reach (manifest, <meta>). */
  subtitle: "Embedded systems & PCB design lab",
  description:
    "Embedded systems & PCB design lab: microcontroller labs with simulators and emulators, board pinouts, the course theory and KiCad.",
  /** The guide this platform is built on (MIT): its credit stays visible in the footer and About. */
  upstream: {
    name: "ESP32 Labs",
    author: "Abderrehmen Gharsallah",
    url: "https://github.com/agharsallah/esp-labs-web",
    license: "MIT",
  },
} as const;
