import { type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { scenePosition } from "@/lib/scroll-progress";
import { useActiveBoard } from "@/platform/board-store";
import { StageBox } from "@/ui/stage3d/StageBox";
import { useStage3d } from "@/ui/stage3d/use-stage";
import { buildDescentScene, DESCENT_STAGE, type DescentScene } from "./descent-scene";
import type { DescentSource } from "./descent-source";
import { buildPackageDescent, packageStage } from "./package-descent";
import type { Floorplan } from "./floorplan";
import styles from "./scenes.module.css";
import { toDevice, useHoverPick } from "./use-hover-pick";
import { useSceneFallback } from "./use-scene-fallback";

interface DescentStageProps {
  plan: Floorplan;
  layers: number;
  /** Etapa 15.1: the active board's descent (its model, the chip's part and anchor). */
  source: DescentSource;
  /** The scroll progress (0-1), read every frame while scrubbing. */
  progress: RefObject<number>;
  /** A layer to show instead of following the scroll (the stepper, with reduced motion). */
  step: number | null;
  onBlockPick?: (id: string) => void;
  onFallback: () => void;
}

/** The descent's 3D stage: builds the scene once and points it at the scroll or the stepper. */
export function DescentStage({ plan, layers, source, progress, step, onBlockPick, onFallback }: DescentStageProps) {
  const { t } = useTranslation("chip");
  const scene = useRef<DescentScene | null>(null);
  const board = useActiveBoard();
  const stage = source.kind === "package" ? packageStage(board) : DESCENT_STAGE;
  // Built once: the page keys this stage by board and chip (descentKey), so a switch builds anew.
  const { boxRef, canvasRef, labelsRef, stageRef, status } = useStage3d(stage, (T, S) => {
    // Every board starts from its own model (Etapa 15.1): the DevKitC dives through its module and
    // can; any other board raises the chip's package from where the chip sits on it.
    scene.current =
      source.kind === "package"
        ? buildPackageDescent(T, S, plan, board, source, onFallback)
        : buildDescentScene(T, S, plan, board, source.anchor);
  });
  useSceneFallback(boxRef, status, onFallback);

  useEffect(() => {
    scene.current?.follow(() => step ?? scenePosition(progress.current, layers));
  }, [step, progress, status, layers]);
  useHoverPick(canvasRef, (x, y) => scene.current?.lift(scene.current.pick(x, y)));

  const at = (e: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const p = toDevice(e, canvas);
    return scene.current?.pick(p.x, p.y) ?? null;
  };

  return (
    <StageBox
      boxRef={boxRef}
      canvasRef={canvasRef}
      labelsRef={labelsRef}
      stageRef={stageRef}
      status={status}
      className={styles.fill}
      label={t("scenes.descent.model", { context: source.kind === "package" ? "package" : undefined, board: board.name })}
      fallback={t("scenes.descent.fallback")}
      onClick={(e) => {
        const id = stageRef.current?.wasClick() ? at(e) : null;
        if (id) onBlockPick?.(id);
      }}
    />
  );
}
