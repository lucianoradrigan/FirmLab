import type { ReactNode } from "react";
import { ANTENNA, type Box, boxAt, capPads, CUT, GAP, heightAtCut, LOOP, type Placement, type Point, WIDTH } from "@/domain/pcb/exercises";
import styles from "./exercises.module.css";

// The five exercises' drawings, in millimetres. They read the same geometry as the check
// (domain/pcb/exercises.ts), so what is seen is what is measured. Names of parts and nets are the
// same in every language; everything else is said beside the drawing.

interface SceneProps {
  readonly at: Placement;
  readonly ok: boolean;
  /** A length written the reader's way: 0.20 or 0,20. */
  readonly mm: (value: number) => string;
  /** Wraps a piece so it can be dragged, from anywhere in `hit`, and moved with the arrows. */
  readonly grip: (piece: string, hit: Box, children: ReactNode) => ReactNode;
}
const ORIGIN: Point = { x: 0, y: 0 };
const pos = (at: Placement, id: string) => at[id] ?? ORIGIN;
const box = (b: Box) => ({ x: b.x0, y: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 });
const points = (list: readonly Point[]) => list.map((p) => `${p.x},${p.y}`).join(" ");

export const SCENES: Readonly<Record<string, (props: SceneProps) => ReactNode>> = {
  loop: LoopScene,
  clearance: ClearanceScene,
  antenna: AntennaScene,
  width: WidthScene,
  cut: CutScene,
};

/** A dimension: a line with its two ends and the number beside it. */
function Measure({ a, b, text, label, size }: { a: Point; b: Point; text: string; label: Point; size: number }) {
  return (
    <g className={styles.measure}>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      <text x={label.x} y={label.y} fontSize={size}>
        {text}
      </text>
    </g>
  );
}

function LoopScene({ at, ok, grip }: SceneProps) {
  const c = pos(at, "cap");
  const [a, b] = capPads(c);
  const pinRows = [4.13, 5.4, 6.67, 7.94, 9.2];
  return (
    <>
      <polygon points={points([LOOP.vdd, a, b, LOOP.gnd])} className={styles.area} data-ok={ok} />
      <polyline points={points([LOOP.vdd, a])} className={styles.track} strokeWidth={0.4} />
      <polyline points={points([b, LOOP.gnd])} className={styles.gndTrack} strokeWidth={0.4} />
      <rect x={1.4} y={3.5} width={5.6} height={6.4} rx={0.2} className={styles.body} />
      {pinRows.map((y) => (
        <g key={y}>
          <rect x={7} y={y - 0.3} width={1.2} height={0.6} className={styles.pad} />
          <rect x={0.2} y={y - 0.3} width={1.2} height={0.6} className={styles.pad} />
        </g>
      ))}
      <text x={2.9} y={7} fontSize={1} textAnchor="middle" className={styles.silk}>
        U1
      </text>
      <text x={6.7} y={5.72} fontSize={0.95} textAnchor="end" className={styles.silk}>
        VDD
      </text>
      <text x={6.7} y={7} fontSize={0.95} textAnchor="end" className={styles.silk}>
        GND
      </text>
      {grip(
        "cap",
        boxAt(c, 3, 4),
        <>
          <rect x={c.x - 0.7} y={c.y - 1.5} width={1.4} height={3} className={styles.court} />
          {[a, b].map((p) => (
            <rect key={p.y} x={p.x - 0.45} y={p.y - 0.45} width={0.9} height={0.9} className={styles.pad} />
          ))}
          <text x={c.x + 1} y={c.y + 0.35} fontSize={0.95} className={styles.silk}>
            C1
          </text>
        </>,
      )}
    </>
  );
}

function ClearanceScene({ at, mm, grip }: SceneProps) {
  const { y } = pos(at, "track");
  const half = GAP.width / 2;
  const top = GAP.fixed + half;
  const gapA = Math.max(y - half - top, 0);
  const gapB = Math.max(GAP.padTop - y - half, 0);
  return (
    <>
      <rect x={0} y={GAP.fixed - half} width={7} height={GAP.width} className={styles.copper} />
      <rect x={2.4} y={GAP.padTop} width={2.2} height={1} className={styles.pad} />
      <text x={0.2} y={1.5} fontSize={0.27} className={styles.silk}>
        SDA
      </text>
      <text x={3.5} y={3.52} fontSize={0.27} textAnchor="middle" className={styles.onPad}>
        VBUS
      </text>
      {grip(
        "track",
        { x0: 0.05, y0: y - 0.35, x1: 6.95, y1: y + 0.35 },
        <>
          <rect x={0} y={y - half} width={7} height={GAP.width} className={styles.copperB} />
          <text x={0.2} y={y + half + 0.32} fontSize={0.27} className={styles.silk}>
            SCL
          </text>
        </>,
      )}
      <Measure a={{ x: 5.4, y: top }} b={{ x: 5.4, y: y - half }} text={`${mm(gapA)} mm`} label={{ x: 5.4, y: 1.5 }} size={0.29} />
      <Measure a={{ x: 4.2, y: y + half }} b={{ x: 4.2, y: GAP.padTop }} text={`${mm(gapB)} mm`} label={{ x: 5.7, y: 3.45 }} size={0.29} />
    </>
  );
}

function AntennaScene({ at, grip }: SceneProps) {
  const cap = pos(at, "cap");
  const conn = pos(at, "conn");
  const zone = pos(at, "zone");
  const { keepout, module } = ANTENNA;
  return (
    <>
      <rect x={0.6} y={zone.y} width={54.8} height={31.4 - zone.y} className={styles.plane} />
      <text x={2} y={30} fontSize={2.2} className={styles.silk}>
        GND
      </text>
      <rect {...box(keepout)} className={styles.keepout} />
      {grip(
        "zone",
        { x0: 0.6, y0: zone.y - 2, x1: 55.4, y1: zone.y + 2 },
        <line x1={0.6} x2={55.4} y1={zone.y} y2={zone.y} className={styles.edge} />,
      )}
      <rect {...box(module)} className={styles.body} />
      <path d="M21 4.6V1.4H25V4.6H29V1.4H33V4.6H35" className={styles.antenna} />
      <rect x={20} y={6.8} width={16} height={16} rx={0.6} className={styles.can} />
      <text x={28} y={15.6} fontSize={2.2} textAnchor="middle" className={styles.onCan}>
        ESP32-S3
      </text>
      {grip(
        "cap",
        boxAt(cap, 8, 6.5),
        <>
          <rect x={cap.x - 2} y={cap.y - 1.2} width={4} height={2.4} rx={0.2} className={styles.part} />
          <rect x={cap.x - 2} y={cap.y - 1.2} width={1} height={2.4} className={styles.pad} />
          <rect x={cap.x + 1} y={cap.y - 1.2} width={1} height={2.4} className={styles.pad} />
          <text x={cap.x + 2.6} y={cap.y + 0.8} fontSize={2.2} className={styles.silk}>
            C1
          </text>
        </>,
      )}
      {grip(
        "conn",
        boxAt(conn, 8, 6.5),
        <>
          <rect x={conn.x - 3} y={conn.y - 2.25} width={6} height={4.5} rx={0.3} className={styles.part} />
          <circle cx={conn.x - 1.3} cy={conn.y} r={0.9} className={styles.pad} />
          <circle cx={conn.x + 1.3} cy={conn.y} r={0.9} className={styles.pad} />
          <text x={conn.x - 5.8} y={conn.y + 0.8} fontSize={2.2} className={styles.silk}>
            J1
          </text>
        </>,
      )}
    </>
  );
}

function WidthScene({ at, mm }: SceneProps) {
  const w = pos(at, "width").x;
  // Widths are drawn three times larger than lengths, or 0.2 mm would not be seen next to 40 mm (its alt says so).
  const k = 3;
  const edge = (WIDTH.between / 2) * k;
  return (
    <>
      <rect x={2} y={6 - (w * k) / 2} width={36} height={w * k} className={styles.copper} />
      <rect x={18} y={6 - edge - 2.6} width={4} height={2.6} className={styles.pad} />
      <rect x={18} y={6 + edge} width={4} height={2.6} className={styles.pad} />
      <text x={2} y={2.4} fontSize={1.7} className={styles.silk}>
        VBAT
      </text>
      <text x={38} y={2.4} fontSize={1.7} textAnchor="end" className={styles.silk}>
        40 mm
      </text>
      <Measure a={{ x: 32, y: 6 - (w * k) / 2 }} b={{ x: 32, y: 6 + (w * k) / 2 }} text={`${mm(w)} mm`} label={{ x: 32, y: 10.6 }} size={1.8} />
    </>
  );
}

function CutScene({ at, ok, grip }: SceneProps) {
  const c = pos(at, "corner");
  const { from, to, slot } = CUT;
  const crossing = heightAtCut(c) < slot.y1 && !ok;
  const h = heightAtCut(c);
  const left = { x: slot.x0 - 0.5, y: h };
  const right = { x: slot.x1 + 0.5, y: h };
  const back = crossing
    ? [to, ...(c.x > slot.x1 ? [c] : []), right, { x: right.x, y: slot.y1 + 0.7 }, { x: left.x, y: slot.y1 + 0.7 }, left, ...(c.x < slot.x0 ? [c] : []), from]
    : [to, c, from];
  return (
    <>
      <rect x={0.6} y={0.6} width={38.8} height={22.8} className={styles.plane} />
      <rect {...box(slot)} className={styles.slot} />
      <text x={2} y={21.8} fontSize={1.6} className={styles.silk}>
        GND
      </text>
      <polyline points={points(back)} className={styles.returning} data-ok={ok} />
      <polyline points={points([from, c, to])} className={styles.track} strokeWidth={0.7} />
      {[from, to].map((p) => (
        <circle key={p.x} cx={p.x} cy={p.y} r={1.1} className={styles.pad} />
      ))}
      <text x={3.2} y={5.6} fontSize={1.6} className={styles.silk}>
        CLK
      </text>
      {grip("corner", boxAt(c, 5, 5), <rect x={c.x - 0.9} y={c.y - 0.9} width={1.8} height={1.8} className={styles.corner} />)}
    </>
  );
}
