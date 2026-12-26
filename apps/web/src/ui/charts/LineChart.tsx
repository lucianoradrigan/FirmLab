import { type PointerEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/ui/Icon";
import { ChartFrame } from "./ChartFrame";
import { thin, valueAt, type XY } from "./geometry/line";
import { linearScale, niceTicks } from "./geometry/scale";
import { type ColorToken, seriesStyle } from "./series";
import { useElementWidth } from "./use-element-width";
import styles from "./charts.module.css";

// Línea P: one or more quantities of the same unit against another (time, almost always). One axis:
// two units are two charts. The legend under it carries the values at the cursor, so nothing is
// only in a tooltip: the cursor follows the pointer, the keyboard (a slider) or the play button.

export interface LineSeries {
  readonly id: string;
  readonly label: string;
  readonly points: readonly XY[];
  /** Its place in the fixed order of colours (0…3); by default, its position. A line keeps its colour when another goes. */
  readonly slot?: number;
}

export interface LineChartProps {
  readonly caption: string;
  readonly x: { readonly label: string; readonly format: (v: number) => string };
  readonly y: { readonly label: string; readonly format: (v: number) => string; readonly min?: number; readonly max?: number };
  readonly series: readonly LineSeries[];
  /** Values to compare with: a limit, a threshold. */
  readonly limits?: readonly { readonly value: number; readonly label: string; readonly bad?: boolean }[];
  /** Stretches of x with a name (a charge's phases, the first 5 ms). */
  readonly bands?: readonly { readonly from: number; readonly to: number; readonly label: string; readonly bad?: boolean }[];
  /** Instants with a name. */
  readonly marks?: readonly { readonly x: number; readonly label: string }[];
  /** The cursor, when the page moves it (or follows it). */
  readonly at?: number;
  readonly onAt?: (x: number) => void;
  /** Offers a play button that runs the cursor along the curve. */
  readonly playable?: boolean;
  /** Height of the drawing, px. */
  readonly height?: number;
}

const COLORS: readonly ColorToken[] = ["--line-1", "--line-2", "--line-3", "--line-4"];
/** A dash each: colour is never the only signal. */
const DASHES = [undefined, "7 4", "2 4", "10 4 2 4"] as const;
const PLAY_MS = 6000;
const TABLE_ROWS = 24;
const slotOf = (s: LineSeries, i: number) => (s.slot ?? i) % COLORS.length;

export function LineChart(props: LineChartProps) {
  const { t } = useTranslation();
  const { series, x, y, limits = [], bands = [], marks = [] } = props;
  const [ref, measured] = useElementWidth<HTMLDivElement>();
  const [own, setOwn] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const xs = series.flatMap((s) => [s.points[0]?.[0] ?? 0, s.points.at(-1)?.[0] ?? 0]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const at = Math.min(x1, Math.max(x0, props.at ?? own ?? x1));
  const move = (v: number) => {
    setOwn(v);
    props.onAt?.(v);
  };

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const next = at + ((x1 - x0) * 50) / PLAY_MS;
      move(Math.min(x1, next));
      if (next >= x1) setPlaying(false);
    }, 50);
    return () => window.clearInterval(timer);
  });

  const W = Math.max(280, measured || 640);
  const H = props.height ?? 230;
  const ys = [...series.flatMap((s) => s.points.map((p) => p[1])), ...limits.map((l) => l.value)];
  const { domain, ticks } = niceTicks(props.y.min ?? Math.min(...ys), props.y.max ?? Math.max(...ys), 4);
  const left = Math.max(...ticks.map((v) => y.format(v).length)) * 6.2 + 12;
  const right = W - 10;
  const top = bands.length || marks.length ? 34 : 12;
  const bottom = H - 34;
  const px = linearScale(x0, x1, left, right);
  const py = linearScale(domain[0], domain[1], bottom, top);
  const xTicks = niceTicks(x0, x1, W < 420 ? 3 : 6).ticks.filter((v) => v >= x0 && v <= x1);
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const inside = ((e.clientX - box.left) / box.width) * W;
    setPlaying(false);
    move(x0 + ((Math.min(right, Math.max(left, inside)) - left) / (right - left)) * (x1 - x0));
  };
  const toggle = () => {
    // At the end, again from the start.
    if (!playing && at >= x1) move(x0);
    setPlaying(!playing);
  };
  const read = (s: LineSeries, v: number) => {
    const value = valueAt(s.points, v);
    return value === null ? "–" : y.format(value);
  };
  const rows = Array.from({ length: TABLE_ROWS + 1 }, (_, i) => x0 + ((x1 - x0) * i) / TABLE_ROWS);

  return (
    <ChartFrame
      caption={props.caption}
      table={{
        columns: [x.label, ...series.map((s) => `${s.label} (${y.label})`)],
        rows: rows.map((v) => ({ key: String(v), cells: [x.format(v), ...series.map((s) => read(s, v))] })),
      }}
      controls={
        <Cursor
          label={t("charts.lineCursor")}
          play={props.playable ? { playing, label: t(playing ? "charts.linePause" : "charts.linePlay"), toggle } : undefined}
          from={x0}
          to={x1}
          at={at}
          text={[x.format(at), ...series.map((s) => `${s.label} ${read(s, at)}`)].join(", ")}
          onAt={(v) => {
            setPlaying(false);
            move(v);
          }}
        />
      }
    >
      <div ref={ref} className={styles.lineHolder}>
        {/* The pointer moves the same cursor as the slider below, which the keyboard uses. */}
        <svg className={styles.line} viewBox={`0 0 ${W} ${H}`} style={{ blockSize: H }} onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons ? point(e) : undefined)} onPointerDown={point}>
          {bands.map((b, i) => {
            const from = px(b.from);
            const wide = px(b.to) - from;
            const room = Math.floor(wide / 6);
            return (
              <g key={`${b.label}-${b.from}`} data-bad={b.bad || undefined} className={styles.band}>
                <rect x={from} y={top} width={Math.max(0, wide)} height={bottom - top} data-odd={i % 2 === 1 || undefined} />
                {b.label.length <= room ? (
                  <text x={from + wide / 2} y={12} textAnchor="middle">
                    {b.label}
                  </text>
                ) : null}
              </g>
            );
          })}
          {ticks.map((v) => (
            <g key={v}>
              <line className={styles.grid} x1={left} x2={right} y1={py(v)} y2={py(v)} />
              <text x={left - 5} y={py(v) + 3.5} textAnchor="end">
                {y.format(v)}
              </text>
            </g>
          ))}
          {xTicks.map((v) => (
            <text key={v} x={px(v)} y={bottom + 14} textAnchor={px(v) > right - 14 ? "end" : "middle"}>
              {x.format(v)}
            </text>
          ))}
          <text x={right} y={H - 5} textAnchor="end">
            {x.label}
          </text>
          <text x={0} y={H - 5}>
            {y.label}
          </text>
          {limits.map((l) => (
            <g key={l.label} className={styles.limit} data-bad={l.bad || undefined}>
              <line x1={left} x2={right} y1={py(l.value)} y2={py(l.value)} />
            </g>
          ))}
          {marks.map((m, i) => (
            <g key={`${m.label}-${m.x}`} className={styles.instant}>
              <line x1={px(m.x)} x2={px(m.x)} y1={top - 6} y2={bottom} />
              <text x={px(m.x) + (px(m.x) > W * 0.7 ? -3 : 3)} y={i % 2 ? 12 : 24} textAnchor={px(m.x) > W * 0.7 ? "end" : "start"}>
                {m.label}
              </text>
            </g>
          ))}
          {series.map((s, i) => (
            <path
              key={s.id}
              className={styles.curve}
              style={seriesStyle(COLORS[slotOf(s, i)])}
              strokeDasharray={DASHES[slotOf(s, i)]}
              d={thin(s.points, Math.round(W / 2)).map((p, k) => `${k ? "L" : "M"}${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join("")}
            />
          ))}
          <line className={styles.cursor} x1={px(at)} x2={px(at)} y1={top} y2={bottom} />
          {series.map((s, i) => {
            const v = valueAt(s.points, at);
            return v === null ? null : <circle key={s.id} className={styles.dot} style={seriesStyle(COLORS[slotOf(s, i)])} cx={px(at)} cy={py(v)} r={4.5} />;
          })}
        </svg>
      </div>
      <dl className={styles.reading}>
        <div>
          <dt>{t("charts.lineAt")}</dt>
          <dd>
            {x.format(at)} {x.label}
          </dd>
        </div>
        {series.map((s, i) => (
          <div key={s.id}>
            <dt>
              <svg className={styles.key} viewBox="0 0 26 8" style={seriesStyle(COLORS[slotOf(s, i)])}>
                <path className={styles.curve} strokeDasharray={DASHES[slotOf(s, i)]} d="M0 4H26" />
              </svg>
              {s.label}
            </dt>
            <dd>
              {read(s, at)} {y.label}
            </dd>
          </div>
        ))}
        {/* The limits are named here, not on the plot: a curve that ends near its limit would cross the name. */}
        {limits.map((l) => (
          <div key={l.label}>
            <dt>
              <svg className={`${styles.key} ${styles.limit}`} data-bad={l.bad || undefined} viewBox="0 0 26 8">
                <line x1={0} x2={26} y1={4} y2={4} />
              </svg>
              {l.label}
            </dt>
            <dd>
              {y.format(l.value)} {y.label}
            </dd>
          </div>
        ))}
      </dl>
    </ChartFrame>
  );
}

function Cursor(props: { readonly label: string; readonly play: { readonly playing: boolean; readonly label: string; readonly toggle: () => void } | undefined; readonly from: number; readonly to: number; readonly at: number; readonly text: string; readonly onAt: (v: number) => void }) {
  return (
    <div className={styles.cursorRow}>
      {props.play ? (
        <button type="button" className={styles.play} aria-label={props.play.label} title={props.play.label} onClick={props.play.toggle}>
          <Icon name={props.play.playing ? "pause" : "play"} size={16} />
        </button>
      ) : null}
      <input type="range" aria-label={props.label} aria-valuetext={props.text} min={0} max={200} step={1} value={props.to > props.from ? Math.round(((props.at - props.from) / (props.to - props.from)) * 200) : 0} onChange={(e) => props.onAt(props.from + (Number(e.target.value) / 200) * (props.to - props.from))} />
    </div>
  );
}
