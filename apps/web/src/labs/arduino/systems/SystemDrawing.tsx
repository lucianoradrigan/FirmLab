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

const list = (s: DeviceState | null, key: string): readonly number[] => (Array.isArray(s?.[key]) ? (s[key] as readonly number[]) : []);

/** The plant, drawn from its state; its name says the same for who does not see it. */
export function SystemDrawing({ kind, state, values }: Props) {
  const { t } = useTranslation("parts");
  return (
    <svg viewBox="0 0 200 120" role="img" aria-label={t(`systems.drawings.${kind}`)} className={styles.drawing}>
      {kind === "battery" ? <Battery cells={n(state, "cells", values["cells"] ?? 3)} soc={n(state, "soc", values["soc"] ?? 100)} /> : null}
      {kind === "cell" ? <Cells of={values["top"] === undefined ? [n(state, "left", values["soc"] ?? 50)] : [cellSoc(state, "top", values), cellSoc(state, "bottom", values)]} /> : null}
      {kind === "wheel" ? <Dial turns={n(state, "turns", n(state, "degrees") / 360)} {...(values["target"] === undefined ? {} : { asked: values["target"] / 360 })} /> : null}
      {kind === "stepper" ? <Dial turns={n(state, "position") / (200 * n(state, "microsteps", 16))} asked={n(state, "asked") / (200 * n(state, "microsteps", 16))} /> : null}
      {kind === "coil" ? <Coil on={state?.["pulled"] === true} diode={values["diode"] === 1} spike={n(state, "spikes") > 0} /> : null}
      {kind === "linear" ? <Linear mm={n(state, "mm", 20)} home={state?.["home"] === true} end={state?.["end"] === true} fitted={values["switches"] === 1} block={values["block"] ?? 0} /> : null}
      {kind === "motor" ? <Motor rpm={n(state, "rpm")} propeller={values["propeller"] === 1} power={values["power"] !== 0} wire={values["wire"] !== 0} /> : null}
      {kind === "arm" ? <Arm points={list(state, "points")} base={list(state, "joints")[0] ?? 0} /> : null}
      {kind === "rover" ? <Rover path={list(state, "path")} x={n(state, "x")} y={n(state, "y")} heading={n(state, "heading")} /> : null}
      {kind === "axis" ? <Axis mm={n(state, "mm", 37)} home={state?.["home"] === true} against={state?.["against"] === true} /> : null}
      {kind === "bus" ? <Bus one={n(state, "servo1", 150)} two={n(state, "servo2", 150)} led={[state?.["led1"] === true, state?.["led2"] === true]} /> : null}
      {kind === "balancer" ? <Balancer tilt={n(state, "tilt")} x={n(state, "x")} held={values["hold"] === 1} /> : null}
      {kind === "plate" ? <Plate c={n(state, "plate", 20)} heating={state?.["heating"] === true} /> : null}
    </svg>
  );
}

/** Línea P: a pair's device tells volts: from 3.0 V, empty, to 4.2 V, full, only for the drawing. */
const cellSoc = (s: DeviceState | null, key: string, values: Readonly<Record<string, number>>) => (typeof s?.[key] === "number" ? ((s[key] - 3) / 1.2) * 100 : (values[key] ?? 50));

const Battery = ({ cells, soc }: { readonly cells: number; readonly soc: number }) => <Cells of={Array.from({ length: cells }, () => soc)} />;

function Cells({ of }: { readonly of: readonly number[] }) {
  return (
    <>
      {of.map((soc, i) => {
        const fill = Math.max(0, Math.min(1, soc / 100)) * 60;
        return (
        <g key={i} transform={`translate(${100 - of.length * 24 + i * 48} 24)`}>
          <rect x="4" y="0" width="40" height="72" rx="5" className={styles.body} />
          <rect x="16" y="-6" width="16" height="6" rx="2" className={styles.metal} />
          <rect x="10" y={6 + 60 - fill} width="28" height={fill} rx="2" className={soc < 10 ? styles.bad : styles.good} />
        </g>
        );
      })}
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

/** From the side, on a floor whose marks go by, 100 mm apart, as it moves. */
function Balancer({ tilt, x, held }: { readonly tilt: number; readonly x: number; readonly held: boolean }) {
  const shift = (((x * 0.3) % 30) + 30) % 30;
  const turn = (x / (Math.PI * 65)) * 360;
  return (
    <>
      <line x1="0" x2="200" y1="106" y2="106" className={styles.arm} />
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1={i * 30 - shift} x2={i * 30 - shift} y1="109" y2="115" className={styles.tick} />
      ))}
      <g transform={`rotate(${tilt} 100 92)`}>
        <rect x="90" y="22" width="20" height="66" rx="4" className={styles.body} />
        <rect x="93" y="28" width="14" height="16" rx="2" className={Math.abs(tilt) > 35 ? styles.bad : styles.good} />
        {held ? <path d="M80 14 H120 M100 14 V22 M80 14 V24 M120 14 V24" fill="none" className={styles.hand} /> : null}
      </g>
      <g transform={`rotate(${turn} 100 92)`}>
        <circle cx="100" cy="92" r="14" className={styles.metal} />
        <line x1="100" y1="92" x2="100" y2="80" className={styles.tick} />
      </g>
    </>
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

/** A turning rotor cannot be shown turn by turn: the ring fills with its speed. */
function Motor({ rpm, propeller, power, wire }: { readonly rpm: number; readonly propeller: boolean; readonly power: boolean; readonly wire: boolean }) {
  const ring = 2 * Math.PI * 44;
  return (
    <>
      <g transform="translate(120 60)">
        <circle r="44" className={styles.body} />
        <circle r="44" transform="rotate(-90)" fill="none" strokeWidth="6" className={styles.gauge} strokeDasharray={`${Math.min(1, rpm / 13000) * ring} ${ring}`} />
        <circle r="18" className={styles.metal} />
        {propeller ? <path d="M-38 -5 Q0 6 38 5 L38 9 Q0 0 -38 -1 Z" className={styles.hotFill} /> : null}
      </g>
      <rect x="14" y="44" width="38" height="32" rx="4" className={power ? styles.good : styles.body} />
      <line x1="52" x2="76" y1="54" y2="54" className={power ? styles.hot : styles.missing} />
      <line x1="52" x2="76" y1="66" y2="66" className={wire ? styles.tick : styles.missing} />
    </>
  );
}

/** From the side (left) and from above (right). */
function Arm({ points, base }: { readonly points: readonly number[]; readonly base: number }) {
  if (points.length < 10) return <line x1="50" x2="50" y1="108" y2="80" className={styles.arm} />;
  const at = (i: number) => [40 + points[i * 2]! * 0.42, 108 - points[i * 2 + 1]! * 0.42] as const;
  const reach = points[8]! * 0.2;
  const a = (base * Math.PI) / 180;
  return (
    <>
      <line x1="8" x2="130" y1="108" y2="108" className={styles.tick} />
      <polyline points={[0, 1, 2, 3, 4].map((i) => at(i).join(",")).join(" ")} className={styles.arm} />
      {[1, 2, 3].map((i) => (
        <circle key={i} cx={at(i)[0]} cy={at(i)[1]} r="4" className={styles.metal} />
      ))}
      <circle cx={at(4)[0]} cy={at(4)[1]} r="4" className={styles.hotFill} />
      <circle cx="152" cy="60" r="6" className={styles.metal} />
      <line x1="152" y1="60" x2={152 + reach * Math.cos(a)} y2={60 - reach * Math.sin(a)} className={styles.arm} />
    </>
  );
}

/** From above: the 1 m square, the path it really followed and the robot. */
function Rover({ path, x, y, heading }: { readonly path: readonly number[]; readonly x: number; readonly y: number; readonly heading: number }) {
  const sx = (v: number) => 70 + v * 0.06;
  const sy = (v: number) => 92 - v * 0.06;
  const pairs = Array.from({ length: path.length / 2 }, (_, i) => `${sx(path[i * 2]!)},${sy(path[i * 2 + 1]!)}`);
  return (
    <>
      <rect x={sx(0)} y={sy(1000)} width="60" height="60" className={styles.guide} />
      <polyline points={[...pairs, `${sx(x)},${sy(y)}`].join(" ")} className={styles.trail} />
      <circle cx={sx(0)} cy={sy(0)} r="3" className={styles.metal} />
      <g transform={`translate(${sx(x)} ${sy(y)}) rotate(${-heading})`}>
        <rect x="-7" y="-5" width="14" height="10" rx="2" className={styles.good} />
        <path d="M7 -4 L13 0 L7 4 Z" className={styles.hotFill} />
      </g>
    </>
  );
}

function Axis({ mm, home, against }: { readonly mm: number; readonly home: boolean; readonly against: boolean }) {
  const x = 30 + mm * 1.4;
  return (
    <>
      <line x1="20" x2="182" y1="62" y2="62" className={styles.arm} />
      <rect x="18" y="40" width="5" height="44" className={against && mm < 0 ? styles.bad : styles.metal} />
      <rect x="181" y="40" width="5" height="44" className={against && mm > 0 ? styles.bad : styles.metal} />
      <rect x={x - 6} y="46" width="14" height="32" rx="3" className={styles.good} />
      <rect x="26" y="90" width="12" height="10" rx="2" className={home ? styles.hotFill : styles.body} />
    </>
  );
}

function Bus({ one, two, led }: { readonly one: number; readonly two: number; readonly led: readonly boolean[] }) {
  return (
    <>
      <path d="M10 106 H190 M60 106 V94 M140 106 V94" className={styles.tick} />
      {[one, two].map((deg, i) => (
        <g key={i} transform={`translate(${60 + i * 80} 56)`}>
          <rect x="-28" y="-36" width="56" height="74" rx="5" className={styles.body} />
          <circle r="22" className={styles.metal} />
          <line x1="0" y1="0" x2="0" y2="-20" transform={`rotate(${deg - 150})`} className={styles.arm} />
          <circle cx="20" cy="-28" r="4" className={led[i] ? styles.hotFill : styles.tick} />
        </g>
      ))}
    </>
  );
}
