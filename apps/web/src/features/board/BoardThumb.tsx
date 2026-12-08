import type { Board } from "@/domain/board";
import { thumbSource } from "./board-image";
import styles from "./BoardThumb.module.css";

const PITCH = 2.54;

/**
 * A board's picture: the image of its 3D model, else its pack's photo or drawing, else a top view
 * drawn from the pack (the PCB at its size, the header pins of its pin list and the microcontroller).
 * Decorative: the card around it names the board.
 */
export function BoardThumb({ board }: { board: Board }) {
  const source = thumbSource(board);
  if (source.kind !== "drawing") {
    return (
      <img
        className={`${styles.thumb} ${source.kind === "render" ? styles.render : ""}`}
        src={source.src}
        alt=""
        loading="lazy"
        decoding="async"
        data-kind={source.kind}
      />
    );
  }
  const pins = (side: "L" | "R") =>
    board.headers.filter((h) => h.side === side).reduce((n, h) => n + h.pins.length, 0);
  const longest = Math.max(pins("L"), pins("R"), 1);
  const w = board.dimensions?.width ?? (longest + 4) * PITCH;
  const h = board.dimensions?.height ?? 25.4;
  const row = (side: "L" | "R", y: number) => {
    const n = pins(side);
    const pitch = Math.min(PITCH, (w * 0.9) / Math.max(n, 1));
    const x0 = (w - (n - 1) * pitch) / 2;
    return Array.from({ length: n }, (_, i) => (
      <circle key={`${side}${i}`} className={styles.pin} cx={x0 + i * pitch} cy={y} r={Math.min(0.8, pitch / 3)} />
    ));
  };
  const chip = Math.min(w, h) * 0.32;
  const edge = Math.min(2, h * 0.08);
  return (
    <svg className={styles.thumb} viewBox={`-2 -2 ${w + 4} ${h + 4}`} aria-hidden="true">
      <rect className={styles.pcb} width={w} height={h} rx={1.5} />
      <rect className={styles.chip} x={(w - chip) / 2} y={(h - chip) / 2} width={chip} height={chip} rx={0.8} />
      <rect className={styles.usb} x={-1} y={h / 2 - 4} width={7} height={8} rx={1} />
      {row("L", edge)}
      {row("R", h - edge)}
    </svg>
  );
}
