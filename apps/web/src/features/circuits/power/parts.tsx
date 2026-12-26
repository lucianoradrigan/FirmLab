import type { ChargeStage } from "@firmlab/sim-core/power";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Band, Finding } from "@/domain/power/labs";
import { useNumber } from "@/features/chip/hooks/use-format";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { Icon } from "@/ui/Icon";
import { dynamicT } from "../i18n";
import styles from "./Power.module.css";

// Línea P, P5: what the eight labs share: controls, figures, verdicts.

export function useLab() {
  const { t } = useTranslation("circuits");
  const num = useNumber();
  return { t: dynamicT(t), num };
}

export function Lab({ children }: { readonly children: ReactNode }) {
  return <div className={styles.lab}>{children}</div>;
}
export const Controls = ({ children }: { readonly children: ReactNode }) => <div className={styles.controls}>{children}</div>;

/** One of several, by its key: its texts are `power.<at>.label` and `power.<at>.<key>`. */
export function Pick<K extends string | number>({ at, of, value, onChange, format }: { readonly at: string; readonly of: readonly K[]; readonly value: K; readonly onChange: (k: K) => void; readonly format?: (k: K) => string }) {
  const { t } = useLab();
  const label = t(`power.${at}.label`);
  return (
    <div className={styles.control}>
      <span>{label}</span>
      <ChoiceGroup label={label} choices={of.map((k) => ({ key: k, label: format ? format(k) : t(`power.${at}.${k}`) }))} value={value} onChange={onChange} />
    </div>
  );
}
export function Range(props: { readonly label: string; readonly min: number; readonly max: number; readonly step: number; readonly value: number; readonly unit: string; readonly digits?: number; readonly onChange: (v: number) => void }) {
  const { num } = useLab();
  const text = `${num(props.value, props.digits ?? 2)} ${props.unit}`;
  return (
    <label className={styles.control}>
      <span>
        {props.label}: <output>{text}</output>
      </span>
      <input type="range" min={props.min} max={props.max} step={props.step} value={props.value} aria-valuetext={text} onChange={(e) => props.onChange(Number(e.target.value))} />
    </label>
  );
}

export function Figures({ of }: { readonly of: readonly { readonly label: string; readonly value: string; readonly note?: string }[] }) {
  return (
    <dl className={styles.figures}>
      {of.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd>
            {f.value}
            {f.note ? <small>{f.note}</small> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What the lab says of what was chosen: its texts are `power.<block>.findings.<id>`. */
export function Verdicts({ block, of }: { readonly block: string; readonly of: readonly Finding[] }) {
  const { t, num } = useLab();
  if (!of.length)
    return (
      <ul className={styles.verdicts} role="status">
        <li data-level="ok">
          <Icon name="check" size={18} /> {t(`power.${block}.findings.none`)}
        </li>
      </ul>
    );
  return (
    <ul className={styles.verdicts} role="status">
      {of.map((f) => (
        <li key={f.id} data-level={f.level}>
          <Icon name={f.level === "ok" ? "check" : f.level === "error" ? "close" : "warning"} size={18} />
          <span>{t(`power.${block}.findings.${f.id}`, Object.fromEntries(Object.entries(f.values ?? {}).map(([k, v]) => [k, num(v, v < 10 ? 2 : 0)])))}</span>
        </li>
      ))}
    </ul>
  );
}

const BAD: ReadonlySet<ChargeStage> = new Set(["cold", "hot", "timeout", "no-cell"]);
/** A charge's stretches, named, for a chart in hours. */
export function useBands() {
  const { t } = useLab();
  return (bands: readonly Band[]) => bands.map((b) => ({ from: b.from, to: b.to, label: t(`power.stages.${b.stage}`), bad: BAD.has(b.stage) }));
}
/** Hours as "3 h 20 min". */
export function useHours() {
  const { t, num } = useLab();
  return (h: number | null) => (h === null ? t("power.never") : h < 1 ? `${num(h * 60, 0)} min` : `${num(Math.floor(h), 0)} h ${num(Math.round((h % 1) * 60), 0)} min`);
}
