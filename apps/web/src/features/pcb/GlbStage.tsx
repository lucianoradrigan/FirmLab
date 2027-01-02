import { useState } from "react";
import { useTranslation } from "react-i18next";
import { createLogger, errorData } from "@/lib/logger";
import { StageBox } from "@/ui/stage3d/StageBox";
import { useStage3d } from "@/ui/stage3d/use-stage";
import styles from "./pcb.module.css";

const log = createLogger("glb-stage");

/** Fits any model in this many scene units, whatever KiCad's export scale. */
const SIZE = 8;

/**
 * A GLB that KiCad exported (a board or one footprint), on the app's 3D stage. The loader and the
 * file arrive only when the stage is shown.
 */
export function GlbStage(props: GlbStageProps) {
  const [attempt, setAttempt] = useState(0);
  return <GlbView key={attempt} {...props} onRetry={() => setAttempt((n) => n + 1)} />;
}

interface GlbStageProps {
  src: string;
  label: string;
  /** Etapa 15.2: a still picture of the same board, shown instead when there is no 3D. */
  picture?: { readonly src: string; readonly alt: string };
  className?: string;
}

function GlbView({ src, label, picture, className, onRetry }: GlbStageProps & { onRetry: () => void }) {
  const { t } = useTranslation("pcb");
  const [unloaded, setUnloaded] = useState(false);
  const { boxRef, canvasRef, labelsRef, stageRef, status } = useStage3d(
    { target: { x: 0, y: 0, z: 0 }, radius: 11, fitWidth: 10, az: 0.7, el: 0.85, fov: 30, spin: false, sway: 0.12, zoom: [0.35, 1.6] },
    (T, stage) => {
      import("three/addons/loaders/GLTFLoader.js")
        .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(src))
        .then((gltf) => {
          // Left the page while loading (a quick navigation): nothing to add it to.
          if (stage.disposed) return;
          const model = gltf.scene;
          const box = new T.Box3().setFromObject(model);
          const size = box.getSize(new T.Vector3());
          model.position.sub(box.getCenter(new T.Vector3()));
          const holder = new T.Group();
          holder.add(model);
          holder.scale.setScalar(SIZE / Math.max(size.x, size.y, size.z, 1e-9));
          stage.scene.add(holder);
        })
        .catch((error: unknown) => {
          log.error("model failed to load", { src, ...errorData(error) });
          setUnloaded(true);
        });
    },
  );
  if (picture && (unloaded || status === "failed" || status === "unloaded")) {
    return <img className={className ?? styles.stage} src={picture.src} alt={picture.alt} />;
  }
  return (
    <StageBox
      boxRef={boxRef}
      canvasRef={canvasRef}
      labelsRef={labelsRef}
      stageRef={stageRef}
      status={unloaded ? "unloaded" : status}
      label={label}
      fallback={t("stage.fallback")}
      onRetry={onRetry}
      className={className ?? styles.stage}
    />
  );
}
