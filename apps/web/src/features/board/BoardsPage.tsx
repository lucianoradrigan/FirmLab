import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { moduleList } from "@/platform/module-registry";
import { BoardGallery } from "./BoardGallery";
import styles from "./BoardsPage.module.css";

/**
 * Every board, and which one is on the reader's bench: the same gallery as the home page. Then
 * the sensors, after the microprocessors as in the board menu, with a way to their power sheets.
 */
export function BoardsPage() {
  const { t } = useTranslation();
  const sensors = moduleList().filter((m) => m.kind === "sensor").length;
  return (
    <section className={styles.page} aria-labelledby="boards-title">
      <header>
        <h2 id="boards-title">{t("boards.title")}</h2>
        <p>{t("boards.intro")}</p>
      </header>
      <BoardGallery />
      <section className={styles.sensors} aria-labelledby="boards-sensors">
        <h3 id="boards-sensors">{t("switcher.groups.sensors")}</h3>
        <p>{t("boards.sensors", { count: sensors })}</p>
        <p>
          <Link to="/boards/sensors">{t("switcher.sensorsAll")} →</Link>
        </p>
      </section>
    </section>
  );
}
