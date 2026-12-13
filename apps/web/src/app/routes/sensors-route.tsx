import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { SensorModelsPage, SensorsIndex } from "@/features/model-wizard/SensorModelsPage";

// Lazy route module (Etapa 17.6): the sensors with models (#/sensors) and one sensor's models
// with the wizard to add one (#/sensors/:sensorId).
export function IndexComponent() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.sensors")}</title>
      <SensorsIndex />
    </>
  );
}

export function SensorComponent() {
  const { t } = useTranslation();
  const { sensorId = "" } = useParams();
  return (
    <>
      <title>{t("titles.sensors")}</title>
      <SensorModelsPage key={sensorId} sensor={sensorId} />
    </>
  );
}
