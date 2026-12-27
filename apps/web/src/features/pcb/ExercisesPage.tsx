import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { TUTORIAL_META } from "@/content/pcb-tutorials";
import { type Box, type Exercise, EXERCISES, HINTS, nudge, type Piece, place, type Point, startOf, WIDTH } from "@/domain/pcb/exercises";
import { Button } from "@/ui/Button";
import { Icon, type IconName } from "@/ui/Icon";
import { SCENES } from "./ExerciseScene";
import { dynamicT } from "./i18n";
import { PcbCrumbs } from "./PcbCrumbs";
import { TOPIC_ICON, topicStyle } from "./topics";
import styles from "./exercises.module.css";

/** The tutorial an exercise belongs to: its unit id and its topic. */
const tutorialOf = (e: Exercise) => {
  const found = Object.entries(TUTORIAL_META).find(([, m]) => m.visual === e.tutorial);
  return found ? { unit: found[0], group: found[1].group } : undefined;
};

/** #/pcb/exercises (P8.5): five small layout problems solved with the mouse, a finger or the arrows. ?ex=cut goes to one. */
export function ExercisesPage() {
  const { t: typed } = useTranslation("pcb");
  const t = dynamicT(typed);
  const [params, setParams] = useSearchParams();
  const wanted = params.get("ex");
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (wanted) list.current?.querySelector<HTMLElement>(`[data-exercise="${CSS.escape(wanted)}"]`)?.focus();
  }, [wanted]);
  const go = (id: string) => {
    if (id === wanted) list.current?.querySelector<HTMLElement>(`[data-exercise="${id}"]`)?.focus();
    else setParams({ ex: id }, { replace: true, preventScrollReset: true });
  };
  return (
    <div className={styles.page} ref={list}>
      <PcbCrumbs trail={[{ label: t("exercises.title") }]} />
      <header>
        <h2>{t("exercises.title")}</h2>
        <p>{t("exercises.intro")}</p>
      </header>
      <p className={styles.model}>
        <Icon name="info" size={20} />
        <span>
          <strong>{t("exercises.model")}</strong> {t("exercises.modelWhy")}
        </span>
      </p>
      <nav aria-label={t("exercises.list")} className={styles.jump}>
        <ol>
          {EXERCISES.map((e, i) => (
            <li key={e.id}>
              <button type="button" onClick={() => go(e.id)}>
                {i + 1}. {t(`exercises.${e.id}.short`)}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      {EXERCISES.map((e, i) => (
        <ExerciseCard key={e.id} exercise={e} number={i + 1} />
      ))}
    </div>
  );
}

function ExerciseCard({ exercise, number }: { exercise: Exercise; number: number }) {
  const { t: typed, i18n } = useTranslation("pcb");
  const t = dynamicT(typed);
  const [at, setAt] = useState(() => startOf(exercise));
  const [hints, setHints] = useState(0);
  const { state, readings } = exercise.check(at);
  const ok = state === "ok";
  const key = `exercises.${exercise.id}`;
  const tutorial = tutorialOf(exercise);
  const format = (v: number, digits: number) => v.toLocaleString(i18n.language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const now = (piece: Piece): Point => at[piece.id] ?? piece.start;
  const move = (piece: Piece, to: (from: Point) => Point) => setAt((all) => ({ ...all, [piece.id]: to(all[piece.id] ?? piece.start) }));
  const Scene = SCENES[exercise.id];
  const moved = hints > 0 || exercise.pieces.some((p) => now(p).x !== p.start.x || now(p).y !== p.start.y);

  const grip = (id: string, hit: Box, children: ReactNode) => {
    const piece = exercise.pieces.find((p) => p.id === id);
    if (!piece) return children;
    const { x, y } = now(piece);
    return (
      <Grip
        key={id}
        piece={piece}
        label={t("exercises.piece", {
          name: t(`${key}.pieces.${id}`),
          place: [...(piece.axis === "y" ? [] : [`x ${format(x, 1)}`]), `y ${format(y, piece.step < 0.1 ? 2 : 1)}`].join(", "),
        })}
        at={{ x, y }}
        hit={hit}
        width={exercise.board.w}
        onMove={(to) => move(piece, to)}
      >
        {children}
      </Grip>
    );
  };

  return (
    <section
      className={styles.card}
      data-exercise={exercise.id}
      tabIndex={-1}
      aria-labelledby={`ex-${exercise.id}`}
      style={topicStyle(tutorial?.group ?? "basics")}
    >
      <h3 id={`ex-${exercise.id}`}>
        {number}. {t(`${key}.title`)}
      </h3>
      <p>{t(`${key}.task`)}</p>
      <div className={styles.work}>
        <svg viewBox={`0 0 ${exercise.board.w} ${exercise.board.h}`} className={styles.board} role="group" aria-label={t(`${key}.alt`)}>
          {Scene ? <Scene at={at} ok={ok} mm={(v) => format(v, 2)} grip={grip} /> : null}
        </svg>
        <div className={styles.side}>
          <div className={styles.answer} data-ok={ok} role="status">
            <Icon name={ok ? "check" : "steps"} size={22} />
            <p>
              <strong>{t(ok ? "exercises.done" : "exercises.notYet")}</strong> {t(`${key}.states.${state}`)}
            </p>
          </div>
          <dl className={styles.readings}>
            {readings.map((r) => (
              <div key={r.id}>
                <dt>{t(`${key}.readings.${r.id}`)}</dt>
                <dd>
                  {format(r.value, r.digits)} {r.unit}
                </dd>
              </div>
            ))}
          </dl>
          {exercise.pieces.map((piece) =>
            piece.axis === "value" ? (
              <label key={piece.id} className={styles.value}>
                <span>
                  {t(`${key}.pieces.${piece.id}`)}: <strong>{format(now(piece).x, 2)} mm</strong>
                </span>
                <input
                  type="range"
                  min={piece.min.x}
                  max={piece.max.x}
                  step={piece.step}
                  value={now(piece).x}
                  aria-valuetext={`${format(now(piece).x, 2)} mm`}
                  onChange={(e) => move(piece, (from) => place(piece, from, { x: Number(e.target.value), y: 0 }))}
                />
              </label>
            ) : (
              <Arrows key={piece.id} piece={piece} name={t(`${key}.pieces.${piece.id}`)} onMove={(dx, dy) => move(piece, (from) => nudge(piece, from, dx, dy))} />
            ),
          )}
          <div className={styles.actions}>
            <Button onClick={() => setHints(hints + 1)} disabled={hints >= HINTS}>
              {t("exercises.hint", { n: Math.min(hints + 1, HINTS), of: HINTS })}
            </Button>
            <Button
              disabled={!moved}
              onClick={() => {
                setAt(startOf(exercise));
                setHints(0);
              }}
            >
              {t("exercises.reset")}
            </Button>
          </div>
          {hints > 0 ? (
            <ol className={styles.hints} aria-live="polite">
              {Array.from({ length: hints }, (_, i) => (
                <li key={i}>{t(`${key}.hints.${i + 1}`)}</li>
              ))}
            </ol>
          ) : null}
          {exercise.id === "width" ? (
            <Link
              to={`/pcb/calculators/trace?current=${WIDTH.current}&length=${WIDTH.length}&copper=${WIDTH.copper}&drop=${WIDTH.drop}&temp=${WIDTH.temp}`}
            >
              {t("exercises.width.calculator")}
            </Link>
          ) : null}
          {tutorial ? (
            <p>
              <Icon name={TOPIC_ICON[tutorial.group]} size={16} /> <Link to={`/pcb/tutorials/${tutorial.unit}`}>{t(`${key}.learn`)}</Link>
            </p>
          ) : null}
        </div>
      </div>
      <details>
        <summary>{t("exercises.why")}</summary>
        <p>{t(`${key}.why`)}</p>
      </details>
    </section>
  );
}

const KEYS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface GripProps {
  readonly piece: Piece;
  readonly label: string;
  readonly at: Point;
  readonly hit: Box;
  readonly width: number;
  readonly onMove: (to: (from: Point) => Point) => void;
  readonly children: ReactNode;
}

/** A piece in the drawing: it follows the pointer, and the arrows when it has the focus (Shift: five steps). */
function Grip({ piece, label, at, hit, width, onMove, children }: GripProps) {
  const held = useRef<Point | null>(null);
  const group = useRef<SVGGElement>(null);
  // A finger on a piece moves the piece, not the page: touch-action is not enough inside an SVG.
  useEffect(() => {
    const g = group.current;
    const stay = (e: TouchEvent) => e.preventDefault();
    g?.addEventListener("touchstart", stay, { passive: false });
    return () => g?.removeEventListener("touchstart", stay);
  }, []);
  const inBoard = (e: PointerEvent<SVGGElement>): Point => {
    const r = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
    const k = r?.width ? width / r.width : 0;
    return { x: (e.clientX - (r?.left ?? 0)) * k, y: (e.clientY - (r?.top ?? 0)) * k };
  };
  const onKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    const arrow = KEYS[e.key];
    if (!arrow) return;
    e.preventDefault();
    onMove((from) => nudge(piece, from, arrow[0], arrow[1], e.shiftKey ? 5 : 1));
  };
  return (
    <g
      ref={group}
      className={styles.grip}
      role="button"
      tabIndex={0}
      aria-label={label}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        const p = inBoard(e);
        held.current = { x: p.x - at.x, y: p.y - at.y };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const from = held.current;
        if (!from) return;
        const p = inBoard(e);
        onMove((now) => place(piece, now, { x: p.x - from.x, y: p.y - from.y }));
      }}
      onPointerUp={() => (held.current = null)}
      onPointerCancel={() => (held.current = null)}
    >
      <rect x={hit.x0} y={hit.y0} width={hit.x1 - hit.x0} height={hit.y1 - hit.y0} className={styles.hit} />
      {children}
    </g>
  );
}

const ARROWS: readonly { id: "left" | "right" | "up" | "down"; d: readonly [number, number]; icon: IconName; turn: number }[] = [
  { id: "left", d: [-1, 0], icon: "up", turn: -90 },
  { id: "up", d: [0, -1], icon: "up", turn: 0 },
  { id: "down", d: [0, 1], icon: "up", turn: 180 },
  { id: "right", d: [1, 0], icon: "up", turn: 90 },
];

/** The same moves as buttons, for a finger or a switch. */
function Arrows({ piece, name, onMove }: { piece: Piece; name: string; onMove: (dx: number, dy: number) => void }) {
  const { t } = useTranslation("pcb");
  return (
    <div className={styles.move} role="group" aria-label={name}>
      <span>{name}</span>
      {ARROWS.filter((a) => piece.axis === "xy" || a.d[0] === 0).map((a) => (
        <button key={a.id} type="button" aria-label={t(`exercises.move.${a.id}`, { name })} onClick={() => onMove(a.d[0], a.d[1])}>
          <span style={{ display: "grid", rotate: `${a.turn}deg` }}>
            <Icon name={a.icon} size={20} />
          </span>
        </button>
      ))}
    </div>
  );
}
