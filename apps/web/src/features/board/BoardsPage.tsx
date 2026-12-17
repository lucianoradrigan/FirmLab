import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { moduleList } from "@/platform/module-registry";
import { BoardGallery } from "./BoardGallery";
import { COMPARE_MAX, compareHref } from "./compare/board-compare";
import styles from "./BoardsPage.module.css";

/**
 * Every board, and which one is on the reader's bench: the same gallery as the home page, here with
 * a tick on each card to compare them (the comparison opens in a new window). Then the sensors,
 * after the microprocessors as in the board menu, and the power calculator.
 */
export function BoardsPage() {
  const { t } = useTranslation();
  const sensors = moduleList().filter((m) => m.kind === "sensor").length;
  const [selected, setSelected] = useState<readonly string[]>([]);
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(0, COMPARE_MAX)));
  return (
    <section className={styles.page} aria-labelledby="boards-title">
      <header>
        <h2 id="boards-title">{t("boards.title")}</h2>
        <p>{t("boards.intro")}</p>
      </header>
      <div className={styles.compareBar} role="group" aria-label={t("boards.compareLabel")}>
        <p>{t("boards.compareHint", { max: COMPARE_MAX, count: selected.length })}</p>
        {selected.length >= 2 ? (
          <Link to={compareHref(selected)} target="_blank" rel="noopener" className={styles.compareGo}>
            {t("boards.compareGo", { count: selected.length })}
          </Link>
        ) : (
          <span className={styles.compareGo} aria-disabled="true">
            {t("boards.compareGo", { count: selected.length })}
          </span>
        )}
        {selected.length ? (
          <button type="button" className={styles.compareClear} onClick={() => setSelected([])}>
            {t("boards.compareClear")}
          </button>
        ) : null}
      </div>
      <BoardGallery compare={{ selected, full: selected.length >= COMPARE_MAX, toggle }} />
      <section className={styles.sensors} aria-labelledby="boards-sensors">
        <h3 id="boards-sensors">{t("switcher.groups.sensors")}</h3>
        <p>{t("boards.sensors", { count: sensors })}</p>
        <p>
          <Link to="/boards/sensors">{t("switcher.sensorsAll")} →</Link>
        </p>
      </section>
      <section className={styles.sensors} aria-labelledby="boards-power">
        <h3 id="boards-power">{t("power.title")}</h3>
        <p>{t("boards.power")}</p>
        <p>
          <Link to="/boards/power">{t("boards.powerGo")} →</Link>
        </p>
      </section>
    </section>
  );
}
