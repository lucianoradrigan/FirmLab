import { useTranslation } from "react-i18next";
import { PowerPage } from "@/features/board/power/PowerPage";

// Lazy route module: the power calculator for a board's cycle.
export function Component() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.power")}</title>
      <PowerPage />
    </>
  );
}
