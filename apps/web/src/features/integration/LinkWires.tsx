import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import type { Wire } from "@/domain/integration";
import styles from "./Integration.module.css";

/** The wires of one connection: a pin on each board per signal (GND included). */
export function LinkWires(props: {
  readonly from: Board | undefined;
  readonly to: Board | undefined;
  readonly wires: readonly Wire[];
  readonly onChange: (wires: Wire[]) => void;
  /** Línea T, T3.5: whether the two boards share their ground (FirmLab joins them unless told not to). */
  readonly ground: boolean;
  readonly onGround: (ground: boolean) => void;
}) {
  const { t } = useTranslation("integration");
  const { from, to, wires, onChange } = props;
  if (!from || !to) return null;
  const set = (i: number, change: Partial<Wire>) => onChange(wires.map((w, k) => (k === i ? { ...w, ...change } : w)));
  return (
    <div className={styles.wires}>
      <p className={styles.meta}>{t("wires.title")}</p>
      {wires.length ? (
        <ol>
          {wires.map((w, i) => (
            <li key={i} className={styles.wire}>
              <PinSelect board={from} value={w.from} label={t("wires.from", { board: from.display.short })} onPin={(pin) => set(i, { from: pin })} />
              <PinSelect board={to} value={w.to} label={t("wires.to", { board: to.display.short })} onPin={(pin) => set(i, { to: pin })} />
              <button type="button" className={styles.quiet} onClick={() => onChange(wires.filter((_, k) => k !== i))}>
                {t("editor.remove")}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>{t("wires.none")}</p>
      )}
      <button type="button" className={styles.quiet} onClick={() => onChange([...wires, { from: "", to: "" }])}>
        {t("wires.add")}
      </button>
      {wires.length ? (
        <label className={styles.ground}>
          <input type="checkbox" checked={props.ground} onChange={(e) => props.onGround(e.target.checked)} />
          <span>{t("wires.ground")}</span>
        </label>
      ) : null}
    </div>
  );
}

function PinSelect(props: { readonly board: Board; readonly value: string; readonly label: string; readonly onPin: (pin: string) => void }) {
  const { t } = useTranslation("integration");
  const { board } = props;
  // Every header pin, ground included: a wired link needs a common GND.
  const pins = [...new Set(board.headers.flatMap((h) => h.pins))];
  return (
    <label className={styles.field}>
      <span>{props.label}</span>
      <select value={props.value} onChange={(e) => props.onPin(e.target.value)}>
        <option value="">{t("parts.choose")}</option>
        {pins.map((p) => {
          const label = board.pinLabels[p];
          return (
            <option key={p} value={p}>
              {label && label !== p ? `${label} (${p})` : p}
            </option>
          );
        })}
      </select>
    </label>
  );
}
