// Etapa 24: the Colegio projects and parts, by id. Apart from projects.ts (which loads code and
// firmware) so the route catalog and the router can name them without loading either.

export const COLEGIO_PROJECT_IDS = ["COL-01", "COL-02", "COL-03", "COL-04", "COL-05", "COL-06", "COL-07", "COL-08", "COL-09", "COL-10"] as const;
export type ColegioProjectId = (typeof COLEGIO_PROJECT_IDS)[number];

/** The catalogue parts Colegio uses (their module.json says "nivel": "ambos"). */
export const COLEGIO_PARTS = ["led", "button", "potentiometer", "ldr", "buzzer-passive", "buzzer-active", "servo", "hc-sr04", "keypad-4x4"] as const;
