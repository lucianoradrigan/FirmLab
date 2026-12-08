import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { MCUS } from "@/platform/mcu-registry";
import { runsLinux } from "@/domain/board";
import { memorySize } from "@/domain/memory-size";
import { useActiveBoard } from "@/platform/board-store";
import styles from "./McuSheet.module.css";

/**
 * The datasheet section for a board whose microcontroller has no interactive chip pages yet: its
 * MCU pack (packs/mcus/<mcu>/mcu.json) as a fact sheet and a pin table, and the official
 * documents. The active board's chip, never the ESP32-S3's pages under another board's name.
 */
export function McuSheet() {
  const { t } = useTranslation();
  const board = useActiveBoard();
  const mcu = MCUS.get(board.mcu);
  const ram = mcu ? memorySize(mcu.memory.ramKB) : null;
  const docs = [...(mcu?.documents ?? []), ...board.datasheets.filter((d) => !mcu?.documents.some((m) => m.url === d.url))];
  return (
    <section className={styles.sheet} aria-labelledby="mcu-title">
      <title>{t("titles.mcu", { mcu: mcu?.name ?? board.display.variant })}</title>
      <header>
        <p className={styles.kicker}>{t("mcuSheet.kicker", { board: board.display.short })}</p>
        <h2 id="mcu-title">{mcu?.name ?? board.display.variant}</h2>
        <p>{t(runsLinux(board) ? "mcuSheet.introSoc" : "mcuSheet.intro", { board: board.display.short })}</p>
      </header>
      {mcu ? (
        <dl className={styles.facts}>
          <div>
            <dt>{t("mcuSheet.vendor")}</dt>
            <dd>{mcu.vendor}</dd>
          </div>
          <div>
            <dt>{t("mcuSheet.core")}</dt>
            <dd>{mcu.core}</dd>
          </div>
          <div>
            <dt>{t("mcuSheet.clock")}</dt>
            <dd>{t("mcuSheet.mhz", { value: mcu.maxClockMHz })}</dd>
          </div>
          <div>
            <dt>{t("mcuSheet.memory")}</dt>
            <dd>
              {mcu.memory.flashKB ? t("mcuSheet.flash", { kb: mcu.memory.flashKB }) : null}{" "}
              {ram ? t(`mcuSheet.ram.${ram.unit}`, { value: ram.value }) : null}
            </dd>
          </div>
          <div>
            <dt>{t("mcuSheet.package")}</dt>
            <dd>{mcu.package}</dd>
          </div>
        </dl>
      ) : null}

      <section aria-labelledby="mcu-docs">
        <h3 id="mcu-docs">{t("boardPage.datasheets")}</h3>
        <ul className={styles.docs}>
          {docs.map((d) => (
            <li key={d.url}>
              <a href={d.url} target="_blank" rel="noopener noreferrer">
                {d.title}
              </a>
              <span className="visually-hidden"> {t("about.newTab")}</span>
            </li>
          ))}
        </ul>
        <p>
          <Link to={`/boards/${board.id}`}>{t("mcuSheet.boardPage", { board: board.display.short })}</Link>
        </p>
      </section>

      {mcu ? (
        <section aria-labelledby="mcu-pins">
          <h3 id="mcu-pins">{t("mcuSheet.pins", { count: mcu.pins.length })}</h3>
          {mcu.functionsComplete ? null : <p className={styles.note}>{t("mcuSheet.partial")}</p>}
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{t("mcuSheet.pin")}</th>
                  <th scope="col">{t("mcuSheet.functions")}</th>
                  <th scope="col">{t("mcuSheet.caution")}</th>
                </tr>
              </thead>
              <tbody>
                {mcu.pins.map((p) => (
                  <tr key={p.name}>
                    <th scope="row">{p.name}</th>
                    <td>{p.functions.join(" · ")}</td>
                    <td>{p.caution ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </section>
  );
}
