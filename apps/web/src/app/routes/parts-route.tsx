import { useTranslation } from "react-i18next";
import { PartCatalog } from "@/features/parts/PartCatalog";
import { PartsPage } from "@/features/parts/PartsPage";

// Lazy route module: the catalogue's parts (Etapa 23.3), then the gallery of the parts library.
export function Component() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.parts")}</title>
      <PartCatalog />
      <PartsPage />
    </>
  );
}
