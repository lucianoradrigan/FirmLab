import { useTranslation } from "react-i18next";
import { ComparePage } from "@/features/board/compare/ComparePage";

// Lazy route module: the boards picked in the gallery, compared side by side.
export function Component() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.compare")}</title>
      <ComparePage />
    </>
  );
}
