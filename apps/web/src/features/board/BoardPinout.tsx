import { useTranslation } from "react-i18next";
import { useLocaleInfo } from "@/i18n/use-locale";
import { useBoard } from "@/platform/use-board";
import {
  type Board,
  boardHeader,
  classifyPin,
  pinIndex,
  pinLabel,
  type PinClass,
  type ProceduralModel,
} from "@/domain/board";
import type { PinSide, PinUse } from "@/domain/lesson";
import { useRgbState } from "./board-signals";
import { roleFill } from "./pin-colour";
import styles from "./BoardPinout.module.css";

// Geometry of the drawing (viewBox 440 wide): board body, pin rows, role tags. The height and where
// the pins start depend on the board's model; several headers on one side are drawn with a gap.
const BX = 140;
const BW = 160;
const PSTEP = 22;
const TAG_W = 50;
const TAG_H = 18;
const LABEL_CHAR_W = 6.3; // IBM Plex Mono at 10.5px

interface Geometry {
  readonly height: number;
  /** The first pin's y. */
  readonly py0: number;
  /** Extra space between two headers of the same side. */
  readonly gap: number;
}

const DRAWN: Record<Exclude<ProceduralModel, "generic-board">, Geometry> = {
  "esp32-devkitc": { height: 640, py0: 96, gap: 0 },
  "nucleo-64": { height: 620, py0: 150, gap: 16 },
};

/** Any other board (a GLB or the generic drawing): as tall as its longest side of pins. */
function fitted(board: Board): Geometry {
  const py0 = 70;
  const gap = 16;
  const rows = (["L", "R"] as const).map((side) => {
    const headers = board.headers.filter((h) => h.side === side);
    return headers.reduce((n, h) => n + h.pins.length, 0) * PSTEP + Math.max(0, headers.length - 1) * gap;
  });
  return { height: py0 + Math.max(...rows, PSTEP) + 40, py0, gap };
}

const geometryOf = (board: Board): Geometry =>
  "procedural" in board.model3d && board.model3d.procedural !== "generic-board"
    ? DRAWN[board.model3d.procedural]
    : fitted(board);

/** Which drawn board the decorations are for: the DevKitC's buttons and LED, the Nucleo's ST-LINK, or none. */
const decorOf = (board: Board) =>
  "procedural" in board.model3d && board.model3d.procedural !== "generic-board" ? board.model3d.procedural : null;

/** Where pin `i` of a side sits: its row, plus a gap for every header boundary before it. */
function pinPos(board: Board, geo: Geometry, side: PinSide, i: number) {
  let boundaries = 0;
  let start = 0;
  for (const header of board.headers.filter((h) => h.side === side)) {
    if (i < start + header.pins.length) break;
    start += header.pins.length;
    boundaries++;
  }
  return {
    x: side === "L" ? BX + 12 : BX + BW - 12,
    y: geo.py0 + i * PSTEP + boundaries * geo.gap,
  };
}

const PAD_FILL: Record<PinClass, string> = {
  safe: "var(--pad)",
  avoid: "var(--danger)",
  power: "var(--power)",
  gnd: "var(--gnd)",
};

interface BoardPinoutProps {
  pins: readonly PinUse[];
  /** The COM port is in use (serial monitor). */
  usb: boolean;
  /** The BOOT button is part of the lesson. */
  boot: boolean;
}

/** The board as a live pinout: pins the lesson uses are tagged with their role. */
export function BoardPinout({ pins, usb, boot }: BoardPinoutProps) {
  const board = useBoard();
  const geo = geometryOf(board);
  const used = new Map(pins.map((u) => [`${u.side}${pinIndex(board, u)}`, u]));
  const { t } = useTranslation();
  const { tag } = useLocaleInfo();
  const uses = new Intl.ListFormat(tag, { type: "unit" }).format(
    pins.map((p) => t("board.pinout.use", { role: p.role, pin: p.pin })),
  );

  return (
    <svg
      className={styles.board}
      viewBox={`0 0 440 ${geo.height}`}
      // The board has a physical left and right: it never mirrors.
      direction="ltr"
      role="img"
      aria-labelledby="board-title board-desc"
    >
      <title id="board-title">{t("board.pinout.title", { board: board.display.short })}</title>
      <desc id="board-desc">
        {pins.length ? t("board.pinout.uses", { uses }) : t("board.pinout.none")}
      </desc>
      <rect
        x={BX}
        y={20}
        width={BW}
        height={geo.height - 40}
        rx={10}
        fill="var(--pcb)"
        stroke="var(--pcb-edge)"
        strokeWidth={2}
      />
      {decorOf(board) === "nucleo-64" ? <NucleoDecor usb={usb} height={geo.height} /> : null}
      {decorOf(board) === "esp32-devkitc" ? <DevKitDecor usb={usb} boot={boot} /> : null}
      {decorOf(board) === null ? <HeaderNames board={board} geo={geo} /> : null}

      {(["L", "R"] as const).map((side) => {
        // Línea P: a module's pads by the number its data sheet gives them.
        const numbers = board.headers.filter((h) => h.side === side).flatMap((h) => h.numbers ?? h.pins.map(() => ""));
        return boardHeader(board, side).map((pin, i) => {
          const { x, y } = pinPos(board, geo, side, i);
          const use = used.get(`${side}${i}`);
          const label = pinLabel(board, pin);
          const labelX = side === "L" ? BX - 8 : BX + BW + 8;
          return (
            <g key={`${side}${i}`}>
              <circle
                cx={x}
                cy={y}
                r={use ? 8 : 6}
                fill={PAD_FILL[classifyPin(board, pin)]}
                stroke={use ? "var(--copper)" : "var(--pcb)"}
                strokeWidth={use ? 3 : 2}
              />
              <text
                x={labelX}
                y={y + 3.5}
                textAnchor={side === "L" ? "end" : "start"}
                className={`${styles.pinLabel} ${use ? styles.used : ""}`}
              >
                {label}
              </text>
              {numbers[i] ? (
                <text x={side === "L" ? x + 12 : x - 12} y={y + 3.5} textAnchor={side === "L" ? "start" : "end"} className={styles.silk}>
                  {numbers[i]}
                </text>
              ) : null}
              {use ? <RoleTag side={side} y={y} label={label} use={use} /> : null}
            </g>
          );
        });
      })}
    </svg>
  );
}

/**
 * A drawing fitted to the pins (a board with its own model file, or a kit) has no silkscreen of its
 * own: each header's name goes above its first pin, so its rows read as connectors.
 */
function HeaderNames({ board, geo }: { board: Board; geo: Geometry }) {
  return (["L", "R"] as const).flatMap((side) => {
    let first = 0;
    return board.headers
      .filter((h) => h.side === side)
      .map((header) => {
        const { y } = pinPos(board, geo, side, first);
        first += header.pins.length;
        return (
          <text
            key={`${side}-${header.id}`}
            x={side === "L" ? BX + 22 : BX + BW - 22}
            y={y - 12}
            textAnchor={side === "L" ? "start" : "end"}
            className={styles.silk}
          >
            {header.id}
          </text>
        );
      });
  });
}

function RoleTag({
  side,
  y,
  label,
  use,
}: {
  side: PinSide;
  y: number;
  label: string;
  use: PinUse;
}) {
  const fill = roleFill(use.kind);
  const gx = side === "L" ? 8 : 440 - 8 - TAG_W;
  const labelW = label.length * LABEL_CHAR_W;
  const x1 = side === "L" ? gx + TAG_W : gx;
  const x2 = side === "L" ? BX - 8 - labelW - 6 : BX + BW + 8 + labelW + 6;
  return (
    <g>
      <rect x={gx} y={y - TAG_H / 2} width={TAG_W} height={TAG_H} rx={4} fill={fill} />
      <line x1={x1} y1={y} x2={x2} y2={y} stroke={fill} strokeWidth={1.5} strokeDasharray="3 3" />
      <text x={gx + TAG_W / 2} y={y + 3.8} textAnchor="middle" className={styles.role}>
        {use.role}
      </text>
    </g>
  );
}

/** The on-board WS2812: simulators drive it through board signals. */
function RgbLed({ cx, cy }: { cx: number; cy: number }) {
  const rgb = useRgbState();
  return (
    <circle
      cx={cx}
      cy={cy}
      r={7 * (rgb?.scale ?? 1)}
      fill={rgb?.color ?? "var(--silk-dim)"}
      stroke="var(--pcb-edge)"
      strokeWidth={2}
      style={rgb?.glow ? { filter: `drop-shadow(0 0 6px ${rgb.color})` } : undefined}
    />
  );
}

/** The DevKitC-1's module, buttons, RGB LED and USB ports. */
function DevKitDecor({ usb, boot }: { usb: boolean; boot: boolean }) {
  return (
    <>
      {/* Module and antenna */}
      <rect x={BX + 32} y={30} width={BW - 64} height={150} rx={4} fill="var(--pcb-edge)" />
      <rect
        x={BX + 40}
        y={64}
        width={BW - 80}
        height={108}
        rx={3}
        fill="var(--silk-dim)"
        opacity={0.35}
      />
      <path
        d={`M${BX + 44} 52 h12 v-12 h12 v12 h12 v-12 h12 v12 h12 v-12 h8`}
        fill="none"
        stroke="var(--pad)"
        strokeWidth={2}
      />
      <text x={BX + BW / 2} y={112} textAnchor="middle" className={styles.silk}>
        ESP32-S3
      </text>
      <text x={BX + BW / 2} y={126} textAnchor="middle" className={styles.silk}>
        WROOM-1 N16R8
      </text>

      {/* BOOT and RST buttons */}
      {(["BOOT", "RST"] as const).map((name) => {
        const x = name === "BOOT" ? BX + 34 : BX + BW - 34;
        const lit = name === "BOOT" && boot;
        return (
          <g key={name}>
            <rect x={x - 12} y={548} width={24} height={16} rx={3} fill="var(--pcb-edge)" />
            <circle
              cx={x}
              cy={556}
              r={lit ? 7 : 5}
              fill={lit ? "var(--copper)" : "var(--silk-dim)"}
            />
            <text x={x} y={576} textAnchor="middle" className={styles.silk}>
              {name}
            </text>
          </g>
        );
      })}

      <RgbLed cx={BX + BW / 2 + 30} cy={470} />
      <text x={BX + BW / 2 + 30} y={492} textAnchor="middle" className={styles.silk}>
        RGB
      </text>

      {/* USB ports: COM lights up when the lesson talks over serial */}
      <rect x={BX + 28} y={596} width={40} height={28} rx={6} fill="var(--silk-dim)" />
      <rect
        x={BX + BW - 68}
        y={596}
        width={40}
        height={28}
        rx={6}
        fill={usb ? "var(--copper)" : "var(--silk-dim)"}
      />
      <text x={BX + 48} y={590} textAnchor="middle" className={styles.silk}>
        USB
      </text>
      <text x={BX + BW - 48} y={590} textAnchor="middle" className={styles.silk}>
        COM
      </text>
    </>
  );
}

/**
 * The NUCLEO-G474RE: the ST-LINK end with its USB (lit while the lesson uses the virtual COM port),
 * the STM32G474RE, B1 USER and B2 RESET, and LD2.
 */
function NucleoDecor({ usb, height }: { usb: boolean; height: number }) {
  const mid = BX + BW / 2;
  return (
    <>
      <rect x={BX + 16} y={30} width={BW - 32} height={80} rx={4} fill="var(--pcb-edge)" />
      <rect
        x={mid - 22}
        y={24}
        width={44}
        height={22}
        rx={5}
        fill={usb ? "var(--copper)" : "var(--silk-dim)"}
      />
      <text x={mid} y={68} textAnchor="middle" className={styles.silk}>
        ST-LINK
      </text>
      <text x={mid} y={82} textAnchor="middle" className={styles.silk}>
        V3E
      </text>
      <line
        x1={BX + 4}
        y1={120}
        x2={BX + BW - 4}
        y2={120}
        stroke="var(--silk-dim)"
        strokeWidth={1.5}
        strokeDasharray="5 4"
      />
      {(
        [
          ["B1", mid - 22, "var(--part-blue)"],
          ["B2", mid + 22, "var(--plastic)"],
        ] as const
      ).map(([name, x, cap]) => (
        <g key={name}>
          <rect x={x - 10} y={132} width={20} height={20} rx={3} fill="var(--pcb-edge)" />
          <circle cx={x} cy={142} r={6} fill={cap} />
          <text x={x} y={166} textAnchor="middle" className={styles.silk}>
            {name}
          </text>
        </g>
      ))}
      <rect x={mid - 30} y={height / 2 - 10} width={60} height={60} rx={3} fill="var(--pcb-edge)" />
      <text x={mid} y={height / 2 + 18} textAnchor="middle" className={styles.silk}>
        STM32
      </text>
      <text x={mid} y={height / 2 + 31} textAnchor="middle" className={styles.silk}>
        G474RE
      </text>
      <circle cx={mid - 36} cy={height / 2 - 40} r={4} fill="var(--part-green)" />
      <text x={mid - 24} y={height / 2 - 37} className={styles.silk}>
        LD2
      </text>
    </>
  );
}
