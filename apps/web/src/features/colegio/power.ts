// Línea T, T2b.1: Colegio's power rule, in one place for the pages (the tutor's is
// apps/api/firmlab_api/assistant/colegio_power.py). The Arduino always runs from the USB cable; the
// motors, and only they, from a holder of three AA cells with a switch, sharing the GND and nothing
// else. The sentences are colegio.json's `power`; which ones a page says depends on its parts.

/** The catalogue's parts that a Colegio project feeds from the battery holder. */
export const HOLDER = "battery-3aa";
export const ON_HOLDER: ReadonlySet<string> = new Set(["dc-motor", "stepper-28byj48"]);

export type PowerText = "usb" | "motors" | "ground";

/** What to say about power on a page that has these parts. */
export const powerTexts = (modules: readonly string[]): readonly PowerText[] =>
  modules.some((m) => ON_HOLDER.has(m) || m === HOLDER) ? ["usb", "motors", "ground"] : ["usb"];
