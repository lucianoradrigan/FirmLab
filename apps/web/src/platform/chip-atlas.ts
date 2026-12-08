// Which microcontrollers have the interactive chip pages (a packs/mcus/<mcu>/chip.json). A lazy
// glob only lists the files: the chip content itself still loads with the chip pages.
const PACKS = import.meta.glob("../../../../packs/mcus/*/chip.json");

const MCUS = new Set(
  Object.keys(PACKS).map((path) => /\/mcus\/([^/]+)\/chip\.json$/.exec(path)?.[1] ?? ""),
);

export const hasChipAtlas = (mcu: string): boolean => MCUS.has(mcu);
