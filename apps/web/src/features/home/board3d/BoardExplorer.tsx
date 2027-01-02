import { lazy, type RefObject, Suspense, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type * as Three from "three";
import { lessonPart } from "@/content/icons";
import type { Board } from "@/domain/board";
import type { LessonEntry } from "@/domain/lesson";
import { boardRender } from "@/features/board/board-render";
import { stillView, useStillView } from "@/lib/quality3d";
import { hasChipAtlas } from "@/platform/chip-atlas";
import { useBoard } from "@/platform/use-board";
import { PartIcon } from "@/ui/parts/PartIcon";
import type { Stage3d } from "@/ui/stage3d/stage3d";
import { StageBox } from "@/ui/stage3d/StageBox";
import { useStage3d } from "@/ui/stage3d/use-stage";
import styles from "./BoardExplorer.module.css";
import { modelOf } from "./models";
import { type BoardPart, boardParts, type PartId, type PartTextId, partLessons } from "./parts";
import type { BoardScene } from "./scene";
import { readStillPoints, type StillPoints, type Vec3 } from "./still";

const SHOWN = 4;
/** More callouts than this and their lines tangle: only the lit part's line is drawn. */
export const CROWDED = 8;

// The calibration mode: development builds only (the import is dropped from production bundles),
// opened with ?calibrate in the page's address.
const Calibrator = import.meta.env.DEV ? lazy(() => import("./calibrate/Calibrator")) : null;

// Etapa 21.6: each board's points on its still picture (tools/board3d/still-points.ts).
const STILL = import.meta.glob<unknown>("../../../assets/board-renders/*.points.json", { eager: true, import: "default" });
export const stillPointsOf = (id: string): StillPoints | null => readStillPoints(STILL[`../../../assets/board-renders/${id}.points.json`]);

/** What tools/board3d/renders.mjs reads from the page (development builds, ?render): the camera and the points. */
export interface RenderSnapshot {
  readonly matrix: readonly number[];
  readonly anchors: Readonly<Record<string, Vec3>>;
  readonly canvas: { readonly w: number; readonly h: number };
}

/** What the calibration mode works on once the stage is up. */
interface Built {
  readonly stage: Stage3d;
  readonly scene: BoardScene;
  /** Each callout's point on the model (scene units), moved in place by the calibration mode. */
  readonly points: ReadonlyMap<PartId, Three.Vector3>;
  /** The camera and the points now, for the still picture's script. */
  readonly snapshot: () => RenderSnapshot;
}

/** The selection, shared by the 3D view and the still picture so a switch keeps it. */
interface Selection {
  readonly picked: PartId | null;
  readonly setPicked: (next: (p: PartId | null) => PartId | null) => void;
}

/**
 * Meet the board: the board on the bench in 3D (remounted per board: see LabsHome) with a callout
 * per part, each tied to the model by a leader line and listing the labs that use that part. Hover
 * or pick a callout to light its part. On a crowded board (more than CROWDED callouts) only the
 * lit callout's line is drawn. Etapa 21.6: when even the basic light is too slow («mínima»), the
 * board's still picture with the points in 2D, the same callouts, and a button back to 3D.
 */
export function BoardExplorer({ lessons }: { lessons: readonly LessonEntry[] }) {
  const board = useBoard();
  // Only the parts the pack anchors on the model get a callout: a board without anchors shows
  // its 3D model alone.
  const parts = boardParts(board).filter((p) => p.anchor);
  const [picked, setPicked] = useState<PartId | null>(null);
  const [search] = useSearchParams();
  const calibrating = Calibrator !== null && search.has("calibrate");
  const state = useStillView();
  const picture = boardRender(board);
  const points = stillPointsOf(board.id);
  const selection: Selection = { picked, setPicked };
  // Each try is a new 3D view: the model is asked for again.
  const [attempt, setAttempt] = useState(0);
  if (state === "still" && picture !== null && points !== null && !calibrating) {
    return <StillExplorer board={board} parts={parts} lessons={lessons} picture={picture} points={points} selection={selection} />;
  }
  return <Explorer3d key={attempt} onRetry={() => setAttempt((n) => n + 1)} board={board} parts={parts} lessons={lessons} selection={selection} calibrating={calibrating} rendering={import.meta.env.DEV && search.has("render")} />;
}

interface ViewProps {
  readonly board: Board;
  readonly parts: readonly BoardPart[];
  readonly lessons: readonly LessonEntry[];
  readonly selection: Selection;
}

interface Explorer3dProps extends ViewProps {
  readonly calibrating: boolean;
  readonly rendering: boolean;
  readonly onRetry: () => void;
}

function Explorer3d({ board, parts, lessons, selection, calibrating, rendering, onRetry }: Explorer3dProps) {
  const model = modelOf(board);
  const crowded = parts.length > CROWDED;
  const [unloaded, setUnloaded] = useState(false);
  const cards = useRef(new Map<PartId, HTMLElement>());
  const scene = useRef<BoardScene | null>(null);
  const [hover, setHover] = useState<PartId | null>(null);
  const { t } = useTranslation("home");
  const [built, setBuilt] = useState<Built | null>(null);
  const { boxRef, canvasRef, labelsRef, stageRef, status } = useStage3d(model.stage, (T, stage) => {
    const points = new Map<PartId, Three.Vector3>();
    // A model file carries its own anchors: the points move to the model actually shown.
    const follow = (anchors: ReadonlyMap<string, Three.Vector3>) => {
      for (const [id, at] of anchors) points.get(id)?.copy(at);
      stage.refresh();
    };
    const drawn = model.build(T, stage, board, () => setUnloaded(true), follow);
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
    const snapshot = (): RenderSnapshot => {
      const m = new T.Matrix4().multiplyMatrices(stage.camera.projectionMatrix, stage.camera.matrixWorldInverse);
      const canvas = stage.renderer.domElement;
      return {
        matrix: [...m.elements],
        anchors: Object.fromEntries([...points].map(([id, at]) => [id, [at.x, at.y, at.z] as const])),
        canvas: { w: canvas.clientWidth, h: canvas.clientHeight },
      };
    };
    setBuilt({ stage, scene: drawn, points, snapshot });
  });

  // Hover previews a part; a pick holds it (touch screens have no hover).
  const lit = hover ?? selection.picked;
  useEffect(() => {
    if (status !== "ready") return;
    stageRef.current?.focus(lit);
    scene.current?.highlight(lit);
  }, [lit, status, stageRef]);

  // Development builds, ?render: the render script reads the camera when it takes the picture.
  useEffect(() => {
    if (!rendering || !built) return;
    const w = window as Window & { __firmlabStill?: () => RenderSnapshot };
    w.__firmlabStill = built.snapshot;
    return () => {
      delete w.__firmlabStill;
    };
  }, [rendering, built]);

  return (
    <>
      <StageBox
        boxRef={boxRef}
        canvasRef={canvasRef}
        labelsRef={labelsRef}
        stageRef={stageRef}
        status={unloaded ? "unloaded" : status}
        className={`${styles.explorer} ${crowded ? styles.crowded : ""}`}
        viewClassName={styles.view}
        label={t(model.label, { board: board.display.short })}
        fallback={t("board.fallback")}
        onRetry={onRetry}
      >
        <PartCards parts={parts} lessons={lessons} lit={lit} selection={selection} setHover={setHover} cards={cards} />
        <Inside board={board} />
      </StageBox>
      {calibrating && Calibrator && built ? (
        <Suspense fallback={null}>
          <Calibrator board={board} stage={built.stage} root={built.scene.root} points={built.points} parts={parts.map((p) => p.id)} />
        </Suspense>
      ) : null}
    </>
  );
}

/** The still picture: the gallery render with each part's point in 2D, no stage and no leaders. */
function StillExplorer({ board, parts, lessons, selection, picture, points }: ViewProps & { readonly picture: string; readonly points: StillPoints }) {
  const [hover, setHover] = useState<PartId | null>(null);
  const { t } = useTranslation("home");
  const lit = hover ?? selection.picked;
  const crowded = parts.length > CROWDED;
  return (
    <div className={`${styles.explorer} ${styles.still} ${crowded ? styles.crowded : ""}`} data-status="still">
      <div className={`${styles.view} ${styles.stillView}`}>
        <figure className={styles.picture}>
          <img src={picture} alt={t(modelOf(board).label, { board: board.display.short })} />
          {parts.map((part, i) => {
            const at = points.points[part.id];
            if (!at) return null;
            return (
              <button
                key={part.id}
                type="button"
                className={`stage-hotspot ${styles.stillPoint}`}
                style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
                data-on={lit === part.id || undefined}
                aria-label={t(`board.parts.${part.id as PartTextId}.title`)}
                aria-pressed={selection.picked === part.id}
                onClick={() => selection.setPicked((p) => (p === part.id ? null : part.id))}
                onPointerEnter={() => setHover(part.id)}
                onPointerLeave={() => setHover(null)}
              >
                {i + 1}
              </button>
            );
          })}
        </figure>
        <p className={styles.stillNote}>
          {t("board.still.note")}{" "}
          <button type="button" className={styles.back3d} onClick={() => stillView.back()}>
            {t("board.still.back")}
          </button>
        </p>
      </div>
      <PartCards parts={parts} lessons={lessons} lit={lit} selection={selection} setHover={setHover} />
      <Inside board={board} />
    </div>
  );
}

function PartCards({
  parts,
  lessons,
  lit,
  selection,
  setHover,
  cards,
}: {
  readonly parts: readonly BoardPart[];
  readonly lessons: readonly LessonEntry[];
  readonly lit: PartId | null;
  readonly selection: Selection;
  readonly setHover: (id: PartId | null) => void;
  /** The 3D view ties a leader to each card. */
  readonly cards?: RefObject<Map<PartId, HTMLElement>>;
}) {
  const { t } = useTranslation("home");
  if (!parts.length) return null;
  return (
    <ol className={styles.cards}>
      {parts.map((part, i) => {
        const uses = partLessons(part, lessons);
        const row = parts.filter((p) => p.side === part.side).indexOf(part) + 1;
        return (
          <li
            key={part.id}
            ref={(el) => {
              if (!cards) return;
              if (el) cards.current.set(part.id, el);
              else cards.current.delete(part.id);
            }}
            className={styles.card}
            data-side={part.side}
            data-part={part.id}
            data-on={lit === part.id || undefined}
            style={{ gridRow: row }}
            onPointerEnter={() => setHover(part.id)}
            onPointerLeave={() => setHover(null)}
          >
            <button
              type="button"
              className={styles.head}
              aria-pressed={selection.picked === part.id}
              onClick={() => selection.setPicked((p) => (p === part.id ? null : part.id))}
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
                {uses.length > SHOWN ? <span className={styles.more}>{t("board.more", { count: uses.length - SHOWN })}</span> : null}
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function Inside({ board }: { readonly board: Board }) {
  const { t } = useTranslation("home");
  return hasChipAtlas(board.mcu) ? (
    <Link to="/datasheet" className={styles.inside}>
      {t("board.goInside")}
    </Link>
  ) : null;
}
