// Línea P, P6: the labs with a schematic of their own in packs/circuits: drawn on the lesson, with its
// KiCad file and its parts list. `minimal` and `node` are the bare module's, made by domain/circuit.

const SYS = Object.fromEntries(Array.from({ length: 13 }, (_, i) => `SYS-${String(i + 1).padStart(2, "0")}`).map((id) => [id, [id.toLowerCase()]]));

export const LAB_CIRCUITS: Readonly<Record<string, readonly string[]>> = {
  ...SYS,
  "MOD-01": ["minimal"],
  "MOD-02": ["minimal"],
  "MOD-03": ["node"],
  "MOD-04": ["node"],
  "POT-01": ["power-adc"],
  "POT-02": ["power-adc"],
  "POT-03": ["power-charge"],
  "POT-04": ["power-linear"],
  "POT-05": ["power-fast"],
  "POT-06": ["power-balance-2s", "power-balance-3s"],
  "POT-07": ["power-adc", "power-load", "power-protect"],
  "POT-08": ["power-qi"],
  "POT-09": ["power-node"],
  "POT-10": ["power-fast", "power-adc", "power-load"],
};
