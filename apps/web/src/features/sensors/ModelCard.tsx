import { useTranslation } from "react-i18next";
import type { LoadedSensorModel } from "@/platform/sensor-model-registry";
import { isScenario } from "@/domain/sensor-models";
import styles from "./sensors.module.css";

/** The model's name and description in the reader's language (model.json has es and en). */
export function useModelText(): (text: { readonly es: string; readonly en: string }) => string {
  const { i18n } = useTranslation();
  const es = (i18n.resolvedLanguage ?? i18n.language).startsWith("es");
  return (text) => (es ? text.es : text.en);
}

/**
 * Where a model comes from and how good it is: the board, the chip, the scenario, its authors and
 * licence; its verdict against captures it was not fitted on; and a visible tag when it is
 * synthetic (not measured).
 */
export function ModelCard({ loaded }: { readonly loaded: LoadedSensorModel }) {
  const { t } = useTranslation("sensors");
  const text = useModelText();
  const { model } = loaded;
  const scenario = loaded.scenario ? (isScenario(loaded.scenario) ? t(`scenarios.${loaded.scenario}`) : loaded.scenario) : "—";
  return (
    <div className={styles.card}>
      <p className={styles.cardHead}>
        <strong>{text(model.nombre)}</strong>
        {loaded.synthetic ? (
          <span className={styles.synthetic} title={t("card.syntheticNote")}>
            {t("card.synthetic")}
          </span>
        ) : null}
        <span className={styles.verdict} data-verdict={loaded.verdict ?? "none"}>
          {t("card.verdict", { verdict: t(`verdict.${loaded.verdict ?? "none"}`) })}
        </span>
      </p>
      <p className={styles.muted}>{text(model.descripcion)}</p>
      <dl className={styles.facts}>
        <div>
          <dt>{t("card.type")}</dt>
          <dd>{t(`type.${model.tipo}`)}</dd>
        </div>
        <div>
          <dt>{t("card.board")}</dt>
          <dd>{model.origen.placa}</dd>
        </div>
        <div>
          <dt>{t("card.chip")}</dt>
          <dd>{model.origen.chip}</dd>
        </div>
        <div>
          <dt>{t("card.scenario")}</dt>
          <dd>{scenario}</dd>
        </div>
        <div>
          <dt>{t("card.authors")}</dt>
          <dd>{model.origen.autores.join(", ")}</dd>
        </div>
        <div>
          <dt>{t("card.license")}</dt>
          <dd>{model.origen.licencia}</dd>
        </div>
      </dl>
      {loaded.calibration ? <p className={styles.muted}>{t("card.calibrated", { chip: loaded.calibration.chip })}</p> : null}
    </div>
  );
}
