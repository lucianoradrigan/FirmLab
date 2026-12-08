import { useTranslation } from "react-i18next";
import { BoardWizardPage } from "@/features/board-kit/BoardWizardPage";

// Lazy route module: the Add-a-board wizard (#/boards/new).
export function Component() {
  const { t } = useTranslation("kit");
  return (
    <>
      <title>{t("title")}</title>
      <BoardWizardPage />
    </>
  );
}
