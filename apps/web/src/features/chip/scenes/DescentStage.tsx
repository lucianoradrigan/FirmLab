import { type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { scenePosition } from "@/lib/scroll-progress";
import { useActiveBoard } from "@/platform/board-store";
import { StageBox } from "@/ui/stage3d/StageBox";
import { useStage3d } from "@/ui/stage3d/use-stage";
import type { ChipPackage } from "@/domain/chip";
import { buildDescentScene, DESCENT_STAGE, type DescentScene } from "./descent-scene";
import { buildPackageDescent, packageStage } from "./package-descent";
import type { Floorplan } from "./floorplan";
import styles from "./scenes.module.css";
import { toDevice, useHoverPick } from "./use-hover-pick";
import { useSceneFallback } from "./use-scene-fallback";

interface DescentStageProps {
  plan: Floorplan;
  layers: number;
  /** Etapa 14.4: the package to open; none: the ESP32-S3's descent through its module. */
  pkg?: ChipPackage;
  /** The scroll progress (0-1), read every frame while scrubbing. */
  progress: RefObject<number>;
  /** A layer to show instead of following the scroll (the stepper, with reduced motion). */
  step: number | null;
  onBlockPick?: (id: string) => void;
  onFallback: () => void;
}

/** The descent's 3D stage: builds the scene once and points it at the scroll or the stepper. */
export function DescentStage({ plan, layers, pkg, progress, step, onBlockPick, onFallback }: DescentStageProps) {
  const { t } = useTranslation("chip");
  const scene = useRef<DescentScene | null>(null);
  const board = useActiveBoard();
  const stage = pkg ? packageStage(board) : DESCENT_STAGE;
  const { boxRef, canvasRef, labelsRef, stageRef, status } = useStage3d(stage, (T, S) => {
    // A chip with a package to open starts from its own board's model (Etapa 14.4); the ESP32-S3
    // dives through the DevKitC's module and can.
    scene.current = pkg ? buildPackageDescent(T, S, plan, board, pkg, onFallback) : buildDescentScene(T, S, plan, board);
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
      label={t("scenes.descent.model", { context: pkg ? "package" : undefined, board: board.name })}
      fallback={t("scenes.descent.fallback")}
      onClick={(e) => {
        const id = stageRef.current?.wasClick() ? at(e) : null;
        if (id) onBlockPick?.(id);
      }}
    />
  );
}
