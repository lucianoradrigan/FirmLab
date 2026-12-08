import { useTranslation } from "react-i18next";
import { BoardGallery } from "./BoardGallery";
import styles from "./BoardsPage.module.css";

/** Every board, and which one is on the reader's bench: the same gallery as the home page. */
export function BoardsPage() {
  const { t } = useTranslation();
  return (
    <section className={styles.page} aria-labelledby="boards-title">
      <header>
        <h2 id="boards-title">{t("boards.title")}</h2>
        <p>{t("boards.intro")}</p>
      </header>
      <BoardGallery />
    </section>
  );
}
