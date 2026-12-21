import { useTranslation } from "react-i18next";
import { PartWizard } from "@/features/part-kit/PartWizard";

// Lazy route module: the Add-a-part wizard (#/parts/new).
export function Component() {
  const { t } = useTranslation("part-kit");
  return (
    <>
      <title>{t("title")}</title>
      <PartWizard />
    </>
  );
}
