import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type * as Three from "three";
import { lessonPart } from "@/content/icons";
import type { LessonEntry } from "@/domain/lesson";
import { hasChipAtlas } from "@/platform/chip-atlas";
import { useBoard } from "@/platform/use-board";
import { PartIcon } from "@/ui/parts/PartIcon";
import type { Stage3d } from "@/ui/stage3d/stage3d";
import { StageBox } from "@/ui/stage3d/StageBox";
import { useStage3d } from "@/ui/stage3d/use-stage";
import styles from "./BoardExplorer.module.css";
import { modelOf } from "./models";
import { boardParts, type PartId, type PartTextId, partLessons } from "./parts";
import type { BoardScene } from "./scene";

const SHOWN = 4;
/** More callouts than this and their lines tangle: only the lit part's line is drawn. */
export const CROWDED = 8;

// The calibration mode: development builds only (the import is dropped from production bundles),
// opened with ?calibrate in the page's address.
const Calibrator = import.meta.env.DEV ? lazy(() => import("./calibrate/Calibrator")) : null;

/** What the calibration mode works on once the stage is up. */
interface Built {
  readonly stage: Stage3d;
  readonly scene: BoardScene;
  /** Each callout's point on the model (scene units), moved in place by the calibration mode. */
  readonly points: ReadonlyMap<PartId, Three.Vector3>;
}

/**
 * Meet the board: the board on the bench in 3D (remounted per board: see LabsHome) with a callout per part, each tied to the model by a leader
 * line and listing the labs that use that part. Hover or pick a callout to light its part. On a
 * crowded board (more than CROWDED callouts) only the lit callout's line is drawn.
 */
export function BoardExplorer({ lessons }: { lessons: readonly LessonEntry[] }) {
  const board = useBoard();
  const model = modelOf(board);
  // Only the parts the pack anchors on the model get a callout: a board without anchors shows
  // its 3D model alone.
  const parts = boardParts(board).filter((p) => p.anchor);
  const crowded = parts.length > CROWDED;
  const [failed, setFailed] = useState(false);
  const cards = useRef(new Map<PartId, HTMLElement>());
  const scene = useRef<BoardScene | null>(null);
  const [picked, setPicked] = useState<PartId | null>(null);
  const [hover, setHover] = useState<PartId | null>(null);
  const { t } = useTranslation("home");
  const [search] = useSearchParams();
  const calibrating = Calibrator !== null && search.has("calibrate");
  const [built, setBuilt] = useState<Built | null>(null);
  const { boxRef, canvasRef, labelsRef, stageRef, status } = useStage3d(
    model.stage,
    (T, stage) => {
      const points = new Map<PartId, Three.Vector3>();
      // A model file carries its own anchors: the points move to the model actually shown.
      const follow = (anchors: ReadonlyMap<string, Three.Vector3>) => {
        for (const [id, at] of anchors) points.get(id)?.copy(at);
        stage.refresh();
      };
      const drawn = model.build(T, stage, board, () => setFailed(true), follow);
      scene.current = drawn;
      stage.occludeWith(drawn.root);
      // No point and no line before the model they point at is on screen (a model file loads
      // after the stage is up); a point hidden behind the board steps aside too (Stage3d).
      const ready = () => drawn.ready();
      parts.forEach((part, i) => {
        const anchor = part.anchor;
        if (!anchor) return;
        const at = new T.Vector3(...anchor);
        points.set(part.id, at);
        const card = cards.current.get(part.id);
        if (card) stage.leader(part.id, at, card, ready);
        stage.label(String(i + 1), at, ready, "stage-hotspot");
      });
      stage.quietLeaders(crowded);
      setBuilt({ stage, scene: drawn, points });
    },
  );

  // Hover previews a part; a pick holds it (touch screens have no hover).
  const lit = hover ?? picked;
  useEffect(() => {
    if (status !== "ready") return;
    stageRef.current?.focus(lit);
    scene.current?.highlight(lit);
  }, [lit, status, stageRef]);

  return (
    <>
    <StageBox
      boxRef={boxRef}
      canvasRef={canvasRef}
      labelsRef={labelsRef}
      stageRef={stageRef}
      status={failed ? "failed" : status}
      className={`${styles.explorer} ${crowded ? styles.crowded : ""}`}
      viewClassName={styles.view}
      label={t(model.label, { board: board.display.short })}
      fallback={t("board.fallback")}
    >
      {parts.length ? (
      <ol className={styles.cards}>
        {parts.map((part, i) => {
          const uses = partLessons(part, lessons);
          const row = parts.filter((p) => p.side === part.side).indexOf(part) + 1;
          return (
            <li
              key={part.id}
              ref={(el) => {
                if (el) cards.current.set(part.id, el);
                else cards.current.delete(part.id);
              }}
              className={styles.card}
              data-side={part.side}
              data-on={lit === part.id || undefined}
              style={{ gridRow: row }}
              onPointerEnter={() => setHover(part.id)}
              onPointerLeave={() => setHover(null)}
            >
              <button
                type="button"
                className={styles.head}
                aria-pressed={picked === part.id}
                onClick={() => setPicked((p) => (p === part.id ? null : part.id))}
                onFocus={() => setHover(part.id)}
                onBlur={() => setHover(null)}
              >
                <span className={styles.icon}>
                  <PartIcon name={part.part} size={44} />
                </span>
                <span className={styles.title}>
                  <span className={styles.num} aria-hidden="true">
                    {i + 1}
                  </span>
                  {t(`board.parts.${part.id as PartTextId}.title`)}
                </span>
              </button>
              <p className={styles.text}>{t(`board.parts.${part.id as PartTextId}.text`)}</p>
              {uses.length ? (
                <p className={styles.uses}>
                  <span className="visually-hidden">{t("board.usedIn")}</span>
                  {uses.slice(0, SHOWN).map((l) => (
                    <Link key={l.id} to={`/lessons/${l.id}`} title={l.title}>
                      <PartIcon name={lessonPart(l.id, l.track)} size={20} />
                      {l.id}
                    </Link>
                  ))}
                  {uses.length > SHOWN ? (
                    <span className={styles.more}>
                      {t("board.more", { count: uses.length - SHOWN })}
                    </span>
                  ) : null}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      ) : null}
      {hasChipAtlas(board.mcu) ? (
        <Link to="/datasheet" className={styles.inside}>
          {t("board.goInside")}
        </Link>
      ) : null}
    </StageBox>
    {calibrating && built ? (
      <Suspense fallback={null}>
        <Calibrator
          board={board}
          stage={built.stage}
          root={built.scene.root}
          points={built.points}
          parts={parts.map((p) => p.id)}
        />
      </Suspense>
    ) : null}
    </>
  );
}
