import { isModelledSensor, MODELLED_SENSORS, type ModelledSensor } from "@firmlab/sim-core/sensors";
import { Suspense } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ModelCard } from "@/features/sensors/ModelCard";
import { modelsFor } from "@/platform/sensor-model-registry";
import { BackBar } from "@/ui/BackBar";
import { Button } from "@/ui/Button";
import { download, zipModel } from "./export";
import { ModelWizard } from "./ModelWizard";
import { deleteModel, useSavedModels } from "./saved-models";
import styles from "./wizard.module.css";

/** The sensors with models (#/sensors): one link each. */
export function SensorsIndex() {
  return (
    <Suspense>
      <Index />
    </Suspense>
  );
}

function Index() {
  const { t } = useTranslation("sensors");
  return (
    <section className={styles.page} aria-labelledby="sensors-title">
      <h2 id="sensors-title">{t("page.indexTitle")}</h2>
      <p>{t("page.indexIntro")}</p>
      <ul>
        {MODELLED_SENSORS.map((s) => (
          <li key={s}>
            <Link to={`/sensors/${s}`}>{t("page.title", { sensor: s.toUpperCase() })}</Link> · {t("page.count", { count: modelsFor(s).length })}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One sensor of the catalogue and its models (Etapa 17.6): the repository's, with their
 * provenance and verdict; the student's own, kept in this browser; and the wizard to make one.
 */
export function SensorModelsPage({ sensor }: { readonly sensor: string }) {
  return <Suspense>{isModelledSensor(sensor) ? <Page sensor={sensor} /> : null}</Suspense>;
}

function Page({ sensor }: { readonly sensor: ModelledSensor }) {
  const { t } = useTranslation("sensors");
  const saved = Object.values(useSavedModels()).filter((m) => m.sensor === sensor);
  const models = modelsFor(sensor);
  return (
    <section className={styles.page} aria-labelledby="sensor-title">
      <BackBar to="/sensors" back={t("page.back")} section={t("page.crumb")} current={sensor.toUpperCase()} />
      <h2 id="sensor-title">{t("page.title", { sensor: sensor.toUpperCase() })}</h2>
      <p>{t("page.intro")}</p>
      <h3>{t("page.repo")}</h3>
      <ul className={styles.models}>
        {models.map((m) => (
          <li key={m.model.id}>
            <ModelCard loaded={m} />
          </li>
        ))}
      </ul>
      <h3>{t("page.mine")}</h3>
      {saved.length === 0 ? (
        <p className={styles.hint}>{t("page.mineNone")}</p>
      ) : (
        <ul className={styles.saved}>
          {saved.map((m) => (
            <li key={m.id}>
              <code>{m.id}</code>
              <span>{t(`verdict.${m.verdict}`)}</span>
              {m.csvLeftOut ? <span className={styles.hint}>{t("page.csvLeftOut")}</span> : null}
              <Button onClick={() => download(zipModel(m.files), `${m.id}.zip`, "application/zip")}>{t("page.exportAgain")}</Button>
              <Button onClick={() => deleteModel(m.id)}>{t("page.delete")}</Button>
            </li>
          ))}
        </ul>
      )}
      <ModelWizard sensor={sensor} />
    </section>
  );
}
