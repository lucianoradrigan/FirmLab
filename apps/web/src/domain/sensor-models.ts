// Etapa 17.4: the names the interface gives the contract's ids (scenarios §5.1, the events a
// response answers, the magnitudes of sim-core's register models). An id outside these lists (a
// new scenario from the bench) is shown as it is written.

export const SCENARIOS = [
  "reposo",
  "encendido-frio",
  "soplido",
  "mano-encima",
  "ventilacion",
  "quieto",
  "seis-caras",
  "giro-x",
  "giro-y",
  "giro-z",
  "agitar",
  "golpecito",
  "vibracion",
  "giro-horizontal",
  "iman-cerca",
  "cerca-notebook",
  "altura",
] as const;
export type Scenario = (typeof SCENARIOS)[number];
export const isScenario = (id: string): id is Scenario => (SCENARIOS as readonly string[]).includes(id);

export const EVENTS = ["soplar", "calor", "aire", "golpe", "agitar", "vibrar", "iman", "notebook"] as const;
export type ModelEvent = (typeof EVENTS)[number];
export const isModelEvent = (id: string): id is ModelEvent => (EVENTS as readonly string[]).includes(id);

export const MAGNITUDES = ["acc_x", "acc_y", "acc_z", "gyr_x", "gyr_y", "gyr_z", "temp", "press", "hum", "gas", "mag_x", "mag_y", "mag_z"] as const;
export type MagnitudeName = (typeof MAGNITUDES)[number];
export const isMagnitude = (id: string): id is MagnitudeName => (MAGNITUDES as readonly string[]).includes(id);

/** What a table's input is called, for the ones the course's models use. */
export const TABLE_INPUTS = ["angulo", "rumbo", "altura"] as const;
export type TableInput = (typeof TABLE_INPUTS)[number];
export const isTableInput = (id: string): id is TableInput => (TABLE_INPUTS as readonly string[]).includes(id);
