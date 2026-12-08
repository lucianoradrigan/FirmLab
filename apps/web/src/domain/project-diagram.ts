import type { ProjectState } from "./integration";

// Etapa 13.6: where each box and line of the project's diagram goes. Boards in a row, each one's
// parts stacked under it, links as arcs above the row. Pure numbers in SVG user units; the
// component (features/integration/ProjectDiagram) draws them.

export interface Box {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface Edge {
  readonly id: string;
  /** An SVG path. */
  readonly d: string;
  /** Where its label goes. */
  readonly lx: number;
  readonly ly: number;
}
export interface Diagram {
  readonly width: number;
  readonly height: number;
  readonly boards: readonly Box[];
  readonly parts: readonly (Box & { readonly board: string })[];
  readonly links: readonly (Edge & { readonly index: number })[];
  readonly wires: readonly (Edge & { readonly part: string })[];
}

const BOARD = { w: 170, h: 64, gap: 50 };
const PART = { w: 150, h: 40, gap: 46 };
const PAD = 16;
const ARC = 30;

export function layoutDiagram(p: ProjectState): Diagram {
  const arcs = p.links.length;
  const top = PAD + (arcs ? ARC + 14 * Math.min(arcs, 4) : 0);
  const boards = p.boards.map((id, i) => ({ id, x: PAD + i * (BOARD.w + BOARD.gap), y: top, w: BOARD.w, h: BOARD.h }));
  const at = new Map(boards.map((b) => [b.id, b]));
  const stack = new Map<string, number>();
  const parts: (Box & { board: string })[] = [];
  for (const part of p.parts ?? []) {
    const b = at.get(part.board);
    if (!b) continue;
    const n = stack.get(b.id) ?? 0;
    stack.set(b.id, n + 1);
    parts.push({ id: part.id, board: b.id, x: b.x + (BOARD.w - PART.w) / 2, y: b.y + BOARD.h + PART.gap + n * (PART.h + PART.gap), w: PART.w, h: PART.h });
  }
  const links: (Edge & { index: number })[] = [];
  p.links.forEach((l, index) => {
    const a = at.get(l.from);
    const b = at.get(l.to);
    if (!a || !b || a === b) return;
    const x1 = a.x + a.w / 2 + (index % 3) * 12 - 12;
    const x2 = b.x + b.w / 2 - (index % 3) * 12 + 12;
    // A cubic's peak is 3/4 of the way to its control points: each arc rises one lane higher.
    const peak = ARC + (index % 4) * 14;
    const cy = top - peak / 0.75;
    links.push({ id: `link-${index}`, index, d: `M ${x1} ${top} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${top}`, lx: (x1 + x2) / 2, ly: top - peak - 3 });
  });
  const wires = parts.map((part) => {
    const b = at.get(part.board);
    const x = part.x + part.w / 2;
    const y1 = b ? b.y + b.h : part.y;
    const prev = parts.filter((q) => q.board === part.board && q.y < part.y).at(-1);
    const from = prev ? prev.y + prev.h : y1;
    return { id: `wire-${part.id}`, part: part.id, d: `M ${x} ${from} L ${x} ${part.y}`, lx: x + 6, ly: (from + part.y) / 2 + 4 };
  });
  const right = Math.max(...boards.map((b) => b.x + b.w), 0) + PAD;
  const bottom = Math.max(...boards.map((b) => b.y + b.h), ...parts.map((q) => q.y + q.h), 0) + PAD;
  return { width: Math.max(right, 200), height: Math.max(bottom, 100), boards, parts, links, wires };
}
