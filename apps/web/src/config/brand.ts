// The platform's name, in one place. The name is a proper noun: it is the same in every
// language and reaches interface text as the {{brand}} variable (i18n/i18n.ts). The subtitle and
// the description are translated: common.json → brand.subtitle, brand.description.
// vite.config.ts reads this file too (page <title>, meta description, PWA manifest), so it must
// stay plain data with no imports.

export const BRAND = {
  /** The full name: header, page titles, manifest. */
  name: "FirmLab",
  /** Under 12 characters, for a phone's home screen. */
  shortName: "FirmLab",
  /** The name drawn as a word mark, written together ("FirmLab"): the second part in the accent colour. */
  wordmark: ["Firm", "Lab"],
  /** English subtitle and description, for the places i18n does not reach (manifest, <meta>). */
  subtitle: "Learn firmware by doing",
  description:
    "Open-source embedded systems lab: browser-emulated Arduino and STM32 labs, ESP32 and Raspberry Pi guides, interactive 3D boards, multi-board integration projects and a local AI tutor that guides without giving away the answer.",
  /** The public repository: source, licence, installation (README) and issues. */
  repo: "https://github.com/lucianoradrigan/FirmLab",
  /** The guide this platform is built on (MIT): its credit stays visible in the footer and About. */
  upstream: {
    name: "ESP32 Labs",
    author: "Abderrehmen Gharsallah",
    url: "https://github.com/agharsallah/esp-labs-web",
    license: "MIT",
  },
} as const;
