// Etapa 24: the Colegio projects and parts, by id. Apart from projects.ts (which loads code and
// firmware) so the route catalog and the router can name them without loading either.

/** The ten, in order, up to the final project. */
export const COLEGIO_MAIN_IDS = ["COL-01", "COL-02", "COL-03", "COL-04", "COL-05", "COL-06", "COL-07", "COL-08", "COL-09", "COL-10"] as const;
/** Línea T, T2b.10: the extra projects, after the ten and in any order. */
export const COLEGIO_EXTRA_IDS = ["COL-11", "COL-12", "COL-13", "COL-14"] as const;
export const COLEGIO_PROJECT_IDS = [...COLEGIO_MAIN_IDS, ...COLEGIO_EXTRA_IDS] as const;
export type ColegioProjectId = (typeof COLEGIO_PROJECT_IDS)[number];

/** A project's place in its list: "4 of 10", or "extra 2 of 4". */
export function placeOf(id: string): { readonly extra: boolean; readonly n: number; readonly total: number } {
  const extra = (COLEGIO_EXTRA_IDS as readonly string[]).indexOf(id);
  return extra >= 0
    ? { extra: true, n: extra + 1, total: COLEGIO_EXTRA_IDS.length }
    : { extra: false, n: (COLEGIO_MAIN_IDS as readonly string[]).indexOf(id) + 1, total: COLEGIO_MAIN_IDS.length };
}

/** The catalogue parts Colegio uses (their module.json says "nivel": "ambos"). */
export const COLEGIO_PARTS = ["led", "button", "potentiometer", "ldr", "buzzer-passive", "buzzer-active", "servo", "hc-sr04", "keypad-4x4", "led-rgb", "ws2812b-strip", "dc-motor", "stepper-28byj48", "battery-3aa"] as const;
