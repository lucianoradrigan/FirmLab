import type { DeviceState } from "@firmlab/sim-core/parts";
import { useTranslation } from "react-i18next";
import type { SystemDrawing as Kind } from "@/content/system-labs";
import styles from "./systems.module.css";

interface Props {
  readonly kind: Kind;
  readonly state: DeviceState | null;
  readonly values: Readonly<Record<string, number>>;
}
const n = (s: DeviceState | null, key: string, or = 0) => (typeof s?.[key] === "number" ? s[key] : or);

/** The plant, drawn from its state; its name says the same for who does not see it. */
export function SystemDrawing({ kind, state, values }: Props) {
  const { t } = useTranslation("parts");
  return (
    <svg viewBox="0 0 200 120" role="img" aria-label={t(`systems.drawings.${kind}`)} className={styles.drawing}>
      {kind === "battery" ? <Battery cells={n(state, "cells", values["cells"] ?? 3)} soc={n(state, "soc", values["soc"] ?? 100)} /> : null}
      {kind === "wheel" ? <Dial turns={n(state, "turns")} /> : null}
      {kind === "stepper" ? <Dial turns={n(state, "position") / (200 * n(state, "microsteps", 16))} asked={n(state, "asked") / (200 * n(state, "microsteps", 16))} /> : null}
      {kind === "coil" ? <Coil on={state?.["pulled"] === true} diode={values["diode"] === 1} spike={n(state, "spikes") > 0} /> : null}
      {kind === "linear" ? <Linear mm={n(state, "mm", 20)} home={state?.["home"] === true} end={state?.["end"] === true} fitted={values["switches"] === 1} block={values["block"] ?? 0} /> : null}
      {kind === "plate" ? <Plate c={n(state, "plate", 20)} heating={state?.["heating"] === true} /> : null}
    </svg>
  );
}

function Battery({ cells, soc }: { readonly cells: number; readonly soc: number }) {
  const fill = Math.max(0, Math.min(1, soc / 100)) * 60;
  return (
    <>
      {Array.from({ length: cells }, (_, i) => (
        <g key={i} transform={`translate(${100 - cells * 24 + i * 48} 24)`}>
          <rect x="4" y="0" width="40" height="72" rx="5" className={styles.body} />
          <rect x="16" y="-6" width="16" height="6" rx="2" className={styles.metal} />
          <rect x="10" y={6 + 60 - fill} width="28" height={fill} rx="2" className={soc < 10 ? styles.bad : styles.good} />
        </g>
      ))}
    </>
  );
}

/** A disc with its mark; with `asked`, a second hand where the program believes it is. */
function Dial({ turns, asked }: { readonly turns: number; readonly asked?: number }) {
  return (
    <g transform="translate(100 60)">
      <circle r="48" className={styles.body} />
      {Array.from({ length: 12 }, (_, i) => (
        <line key={i} y1="-46" y2="-41" transform={`rotate(${i * 30})`} className={styles.tick} />
      ))}
      {asked === undefined ? null : <line y1="0" y2="-38" transform={`rotate(${(asked % 1) * 360})`} className={styles.ghost} />}
      <g transform={`rotate(${(turns % 1) * 360})`}>
        <line y1="0" y2="-34" className={styles.hand} />
        <circle cy="-34" r="4" className={styles.good} />
      </g>
      <circle r="5" className={styles.metal} />
    </g>
  );
}

function Coil({ on, diode, spike }: { readonly on: boolean; readonly diode: boolean; readonly spike: boolean }) {
  return (
    <>
      <rect x="40" y="20" width="60" height="40" rx="4" className={styles.body} />
      {[50, 60, 70, 80, 90].map((x) => (
        <line key={x} x1={x} x2={x} y1="22" y2="58" className={on ? styles.hot : styles.tick} />
      ))}
      <rect x={on ? 74 : 94} y="35" width="60" height="10" rx="2" className={styles.metal} />
      {diode ? (
        <g className={styles.good}>
          <path d="M62 78 L78 72 L78 84 Z" />
          <rect x="58" y="71" width="3" height="14" />
        </g>
      ) : (
        <line x1="56" x2="84" y1="78" y2="78" className={styles.missing} />
      )}
      <rect x="60" y="94" width="22" height="18" rx="2" className={spike ? styles.bad : styles.body} />
      {spike ? <path d="M96 88 l-8 12 h6 l-6 12" className={styles.bolt} /> : null}
    </>
  );
}

function Linear({ mm, home, end, fitted, block }: { readonly mm: number; readonly home: boolean; readonly end: boolean; readonly fitted: boolean; readonly block: number }) {
  const x = 70 + mm * 2;
  return (
    <>
      <rect x="10" y="42" width="70" height="36" rx="6" className={styles.body} />
      <rect x="40" y="54" width={x - 40} height="12" rx="3" className={styles.metal} />
      <circle cx={x} cy="60" r="9" className={styles.good} />
      {fitted ? (
        <>
          <rect x="66" y="88" width="12" height="10" rx="2" className={home ? styles.hotFill : styles.body} />
          <rect x="164" y="88" width="12" height="10" rx="2" className={end ? styles.hotFill : styles.body} />
        </>
      ) : null}
      {block > 0 ? <rect x={82 + block * 2} y="36" width="6" height="48" className={styles.bad} /> : null}
    </>
  );
}

function Plate({ c, heating }: { readonly c: number; readonly heating: boolean }) {
  const h = Math.max(0, Math.min(1, c / 100)) * 80;
  return (
    <>
      <rect x="20" y="66" width="110" height="12" rx="3" className={styles.metal} />
      {[36, 56, 76, 96, 116].map((x) => (
        <path key={x} d={`M${x} 96 q6 -7 0 -14`} className={heating ? styles.hot : styles.tick} />
      ))}
      <rect x="155" y="14" width="14" height="88" rx="7" className={styles.body} />
      <rect x="158" y={98 - h} width="8" height={h} rx="4" className={styles.bad} />
    </>
  );
}
