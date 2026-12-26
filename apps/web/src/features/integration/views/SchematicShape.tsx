import type { Item } from "@/domain/schematic/layout";
import styles from "./Views.module.css";

/** One stroke of a schematic (domain/schematic/layout.ts), in the page's colours. */
export function Shape({ it, selected }: { readonly it: Item; readonly selected: boolean }) {
  const cls = [styles[`r_${it.role}`], it.bus ? styles[`b_${it.bus}`] : undefined, selected ? styles.sel : undefined].filter(Boolean).join(" ");
  const n = it.n;
  // Etapa 26.4: its block (to move it) and its net (to choose it; only wires and labels).
  const common = { className: cls, "data-part": it.part, "data-block": it.block, "data-net": it.role === "wire" || it.role === "label" ? it.net : undefined };
  switch (it.kind) {
    case "line":
      return <line {...common} x1={n[0]} y1={n[1]} x2={n[2]} y2={n[3]} />;
    case "rect":
      return <rect {...common} x={n[0]} y={n[1]} width={n[2]} height={n[3]} />;
    case "poly":
      return <polygon {...common} data-fill={it.fill || undefined} points={n.join(" ")} />;
    case "circle":
      return <circle {...common} data-fill={it.fill || undefined} cx={n[0]} cy={n[1]} r={n[2]} />;
    case "text":
      return (
        <text {...common} x={n[0]} y={n[1]} textAnchor={it.anchor} fontSize={it.size} fontWeight={it.bold ? 700 : undefined}>
          {it.text}
        </text>
      );
  }
}
