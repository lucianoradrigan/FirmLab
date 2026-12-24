import { useTranslation } from "react-i18next";
import { ChartFrame } from "@/ui/charts/ChartFrame";
import { useFormat } from "@/ui/charts/use-format";
import styles from "./systems.module.css";

export interface TimeRow {
  readonly t: number;
  readonly v: readonly number[];
}
const W = 480;
const H = 170;
const [LEFT, RIGHT, TOP, BOTTOM] = [38, 8, 8, 18];
/** The table shows the last ones only: it is read, not scrolled. */
const TABLE_ROWS = 12;

/** The last seconds of up to three signals. Each line has its own dash as well as its colour. */
export function TimeChart({ caption, rows, seconds, min, max, series }: { readonly caption: string; readonly rows: readonly TimeRow[]; readonly seconds: number; readonly min: number; readonly max: number; readonly series: readonly string[] }) {
  const { t } = useTranslation("parts");
  const f = useFormat();
  const end = Math.max(rows.at(-1)?.t ?? 0, seconds);
  const x = (at: number) => LEFT + ((at - (end - seconds)) / seconds) * (W - LEFT - RIGHT);
  const y = (v: number) => TOP + ((max - Math.max(min, Math.min(max, v))) / (max - min)) * (H - TOP - BOTTOM);
  const ticks = [0, 1, 2, 3, 4].map((i) => min + ((max - min) * i) / 4);
  return (
    <ChartFrame
      caption={caption}
      table={{
        columns: [t("systems.time"), ...series],
        rows: rows.slice(-TABLE_ROWS).map((r, i) => ({ key: String(i), cells: [`${f(r.t)} s`, ...r.v.map(f)] })),
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className={styles.chart}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} className={styles.grid} />
            <text x={LEFT - 5} y={y(v) + 3} textAnchor="end">
              {f(v)}
            </text>
          </g>
        ))}
        {series.map((name, i) => (
          <polyline key={name} data-series={i} className={styles.line} points={rows.map((r) => `${x(r.t).toFixed(1)},${y(r.v[i] ?? 0).toFixed(1)}`).join(" ")} />
        ))}
        <text x={LEFT} y={H - 5}>
          {`−${seconds} s`}
        </text>
      </svg>
      <ul className={styles.legend}>
        {series.map((name, i) => (
          <li key={name}>
            <svg viewBox="0 0 24 6" width="24" height="6">
              <line x1="0" x2="24" y1="3" y2="3" data-series={i} className={styles.line} />
            </svg>
            {name}
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}
