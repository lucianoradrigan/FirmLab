import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { boardRender } from "@/features/board/board-render";
import { useActiveBoard } from "@/platform/board-store";
import { useReducedMotion } from "@/lib/media";
import type { DescentSource } from "./descent-source";
import { DescentStage } from "./DescentStage";
import { FlatFloorplan } from "./FlatFloorplan";
import { type DieBlock, floorplan } from "./floorplan";
import { LayerStepper } from "./LayerStepper";
import styles from "./scenes.module.css";
import { useDescentPlayer } from "./use-descent-player";

export interface ChipDescentProps {
  blocks: readonly DieBlock[];
  /** One caption per layer, for the stepper and screen readers: their count is the layer count. */
  layerCaptions: readonly string[];
  /** The chip's name, for the fallback's caption. */
  chip: string;
  /** Etapa 15.1: the active board's descent (descentSource). */
  source: DescentSource;
  onBlockPick?: (id: string) => void;
  /** Called when the layer changes. */
  onLayerChange?: (layer: number) => void;
  /** The page's caption card for a layer, drawn under the pinned stage. */
  children?: (layer: number) => ReactNode;
}

/**
 * From the board down to the die, as a player of its own (Etapa 15.6): it plays by itself the
 * first time it comes into view, layer by layer, and the reader can pause, step or pick a layer;
 * the page's scroll no longer drives it. With reduced motion it does not play by itself and each
 * step is immediate. Falls back to the flat floor plan when 3D can't run or is too slow.
 */
export function ChipDescent({
  blocks,
  layerCaptions,
  chip,
  source,
  onBlockPick,
  onLayerChange,
  children,
}: ChipDescentProps) {
  const layers = layerCaptions.length;
  const { t } = useTranslation("chip");
  const reduced = useReducedMotion();
  const [flat, setFlat] = useState(false);
  const { layer, playing, viewRef, step, play, pause } = useDescentPlayer(layers, !reduced);
  const plan = floorplan(blocks);
  const board = useActiveBoard();
  const render = boardRender(board);

  const changed = useEffectEvent((l: number) => onLayerChange?.(l));
  useEffect(() => changed(layer), [layer]);

  return (
    <section ref={viewRef} className={styles.descent}>
      <div className={styles.pinned}>
        {flat ? (
          <div className={styles.flatDescent}>
            {/* Without 3D the active board still comes first (Etapa 15.1): its picture, then the die. */}
            {render ? (
              <figure className={styles.boardFigure}>
                <img src={render} alt="" />
                <figcaption>{t("scenes.descent.boardFigure", { board: board.name, chip })}</figcaption>
              </figure>
            ) : null}
            <FlatFloorplan plan={plan} onPick={onBlockPick} />
          </div>
        ) : (
          <DescentStage
            plan={plan}
            source={source}
            step={layer}
            onBlockPick={onBlockPick}
            onFallback={() => setFlat(true)}
          />
        )}
        <div className={styles.caption}>
          {children?.(layer)}
          <LayerStepper
            captions={layerCaptions}
            layer={layer}
            onStep={step}
            playing={playing}
            onPlay={play}
            onPause={pause}
          />
          <p className="visually-hidden" aria-live="polite">
            {t("scenes.descent.layer", {
              n: layer + 1,
              count: layers,
              caption: layerCaptions[layer] ?? "",
            })}
          </p>
        </div>
      </div>
    </section>
  );
}
