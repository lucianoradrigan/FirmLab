import { useTranslation } from "react-i18next";
import { BoardsPage } from "@/features/board/BoardsPage";

// Lazy route module: every board pack (#/boards).
export function Component() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.boards")}</title>
      <BoardsPage />
    </>
  );
}
