import { type Environment, environment, ENVIRONMENTS } from "@firmlab/sim-core/rf";
import { useTranslation } from "react-i18next";
import shared from "../Integration.module.css";
import styles from "./Iot.module.css";

const LIMITS = { n: [1.5, 6, 0.1], sigmaDb: [0, 15, 0.5], extraLossDb: [0, 60, 1] } as const;

/** The place by its usual numbers, which can be changed: typical, not measured. */
export function EnvironmentFields({ env, onChange }: { readonly env: Environment; readonly onChange: (env: Environment) => void }) {
  const { t } = useTranslation("integration");
  return (
    <>
      <label className={shared.field}>
        <span>{t("iot.radio.env")}</span>
        <select value={env.id} onChange={(e) => onChange(environment(e.target.value))}>
          {ENVIRONMENTS.map((e) => (
            <option key={e.id} value={e.id}>
              {t(`iot.radio.envs.${e.id}`)}
            </option>
          ))}
        </select>
      </label>
      {(["n", "sigmaDb", "extraLossDb"] as const).map((k) => {
        const [min, max, step] = LIMITS[k];
        return (
          <label key={k} className={`${shared.field} ${styles.number}`}>
            <span>{t(`iot.radio.${k}`)}</span>
            <input
              type="number"
              min={min}
              max={max}
              step={step}
              value={env[k]}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (e.target.value !== "" && Number.isFinite(v)) onChange({ ...env, [k]: Math.min(max, Math.max(min, v)) });
              }}
            />
          </label>
        );
      })}
    </>
  );
}
