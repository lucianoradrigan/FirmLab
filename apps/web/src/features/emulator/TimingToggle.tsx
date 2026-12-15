import type { TimingMode } from "@firmlab/sim-core/sensors";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import styles from "./timing.module.css";

/**
 * Etapa 18.6 (decision D6): the sensors' times, "real" (measured on the IM-V2, the default) or
 * "ideal" (everything at once, as before). It changes a running program at once.
 */
export function TimingToggle({ mode, onMode }: { readonly mode: TimingMode; readonly onMode: (mode: TimingMode) => void }) {
  const { t } = useTranslation("emulator");
  const name = useId();
  return (
    <fieldset className={styles.toggle}>
      <legend>{t("timing.title")}</legend>
      <div className={styles.options}>
        {(["real", "ideal"] as const).map((m) => (
          <label key={m} className={styles.option} data-checked={mode === m || undefined}>
            <input type="radio" name={name} value={m} checked={mode === m} onChange={() => onMode(m)} />
            <span>{t(`timing.${m}`)}</span>
          </label>
        ))}
      </div>
      <p className={styles.explain}>{t(mode === "real" ? "timing.explainReal" : "timing.explainIdeal")}</p>
    </fieldset>
  );
}
