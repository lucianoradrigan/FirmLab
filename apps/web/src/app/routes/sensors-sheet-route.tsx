import { useTranslation } from "react-i18next";
import { SensorsPage } from "@/features/board/sensors/SensorsPage";

// Lazy route module: the sensors on the board and in the catalogue, with their supply currents.
export function Component() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.sensorSheets")}</title>
      <SensorsPage />
    </>
  );
}
