import { type CSSProperties, type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { boardRender } from "@/features/board/board-render";
import { useActiveBoard } from "@/platform/board-store";
import { useReducedMotion } from "@/lib/media";
import { useScrollProgress } from "@/lib/use-scroll-progress";
import type { DescentSource } from "./descent-source";
import { DescentStage } from "./DescentStage";
import { FlatFloorplan } from "./FlatFloorplan";
import { type DieBlock, floorplan } from "./floorplan";
import { LayerStepper } from "./LayerStepper";
import styles from "./scenes.module.css";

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
 * From the board down to the die. Scrolling through the tall section scrubs the camera through
 * its layers; with reduced motion it is one screen with a layer stepper instead. Falls back to
 * the flat floor plan when 3D can't run or is too slow on a phone.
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
  const section = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const [flat, setFlat] = useState(false);
  const [step, setStep] = useState(0);
  const scrubbing = !reduced && !flat;
  const { progress, layer: scrolled } = useScrollProgress(section, layers, scrubbing);
  const layer = scrubbing ? scrolled : step;
  const plan = floorplan(blocks);
  const board = useActiveBoard();
  const render = boardRender(board);

  const changed = useEffectEvent((l: number) => onLayerChange?.(l));
  useEffect(() => changed(layer), [layer]);

  return (
    <section
      ref={section}
      className={styles.descent}
      data-mode={scrubbing ? "scroll" : "step"}
      style={{ "--layers": layers } as CSSProperties}
    >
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
            layers={layers}
            source={source}
            progress={progress}
            step={scrubbing ? null : step}
            onBlockPick={onBlockPick}
            onFallback={() => setFlat(true)}
          />
        )}
        <div className={styles.caption}>
          {children?.(layer)}
          {!scrubbing && !flat ? (
            <LayerStepper captions={layerCaptions} layer={step} onStep={setStep} />
          ) : null}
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
