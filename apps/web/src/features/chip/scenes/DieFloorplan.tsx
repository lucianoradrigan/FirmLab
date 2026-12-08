import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FamilyLegend } from "../ui/FamilyLegend";
import { DieStage } from "./DieStage";
import { FlatFloorplan } from "./FlatFloorplan";
import { type DieBlock, floorplan } from "./floorplan";
import styles from "./scenes.module.css";

export interface DieFloorplanProps {
  /** The chip's name, for the 3D stage's label. */
  chip: string;
  blocks: readonly DieBlock[];
  onBlockPick?: (id: string) => void;
}

/**
 * The die alone, for the atlas header: block tiles in 3D raised by coverage, with the same tiles
 * as a key of families and a compact row of buttons under it (hovering or focusing one lifts its tile), so 3D is never the only
 * way in. The list alone stays when 3D can't run or is too slow.
 */
export function DieFloorplan({ chip, blocks, onBlockPick }: DieFloorplanProps) {
  const { t } = useTranslation("chip");
  const [flat, setFlat] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const plan = floorplan(blocks);
  return (
    <div className={styles.die}>
      {flat ? null : (
        <DieStage
          chip={chip}
          plan={plan}
          lit={lit}
          onLight={setLit}
          onBlockPick={onBlockPick}
          onFallback={() => setFlat(true)}
        />
      )}
      {/* Etapa 13.9: the tiles are grouped by family, not where the blocks sit on the silicon. */}
      <p className={styles.schematic}>{t("scenes.die.schematic")}</p>
      <FamilyLegend />
      <FlatFloorplan plan={plan} lit={lit} onPick={onBlockPick} onLight={setLit} variant={flat ? "grid" : "chips"} />
    </div>
  );
}
