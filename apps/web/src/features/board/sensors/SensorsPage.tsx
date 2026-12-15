import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { isModelledSensor } from "@firmlab/sim-core/sensors";
import { useModuleText } from "@/features/integration/module-text";
import { useActiveBoard } from "@/platform/board-store";
import { moduleList } from "@/platform/module-registry";
import { onboardSensors } from "@/platform/onboard-sensors";
import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { useNumber } from "@/features/chip/hooks/use-format";
import { currentText, type SensorSheet, sensorSheets } from "@/features/chip/logic/sensor-sheets";
import styles from "@/features/chip/pages/page.module.css";
import sheet from "./SensorsPage.module.css";

/**
 * #/boards/sensors (the Sensors group of the board menu): the sensors on the active board, then the rest of the catalogue. Each card
 * gives the bus and address, the supply range and the supply current per mode, each figure cited
 * to its table in the part's datasheet (a figure the document does not give is not shown).
 * ?sensor=<id> opens on that card (the hash router owns location.hash).
 */
export function SensorsPage() {
  const { t } = useTranslation("chip");
  const board = useActiveBoard();
  const { onBoard, catalogue } = sensorSheets(onboardSensors(board.id), moduleList());
  const at = useSearchParams()[0].get("sensor");
  useEffect(() => {
    if (at) document.getElementById(`sensor-${at}`)?.scrollIntoView({ block: "start" });
  }, [at]);
  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <p className={styles.kicker}>{t("sensors.kicker")}</p>
        <h1 className={styles.title}>{t("pages.sensors")}</h1>
        <p className={styles.lead}>{t("sensors.lead")}</p>
      </header>
      {onBoard.length ? (
        <section className={styles.tight} aria-labelledby="sensors-board">
          <h2 id="sensors-board" className={styles.h2}>
            {t("sensors.onBoard", { board: board.display.short })}
          </h2>
          <ul className={sheet.grid}>
            {onBoard.map((s) => (
              <SensorCard key={s.key} sensor={s} />
            ))}
          </ul>
        </section>
      ) : null}
      <section className={styles.tight} aria-labelledby="sensors-catalogue">
        <h2 id="sensors-catalogue" className={styles.h2}>
          {t(onBoard.length ? "sensors.catalogueMore" : "sensors.catalogue")}
        </h2>
        <ul className={sheet.grid}>
          {catalogue.map((s) => (
            <SensorCard key={s.key} sensor={s} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function SensorCard({ sensor }: { sensor: SensorSheet }) {
  const { t } = useTranslation("chip");
  const text = useModuleText();
  const num = useNumber();
  const m = sensor.module;
  const plain = t as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
  return (
    <li className={sheet.card} id={m ? `sensor-${m.id}` : undefined}>
      <h3 className={styles.h3}>{m ? text.name(m.id) : sensor.name}</h3>
      <p className={sheet.meta}>
        {t(`sensors.bus.${sensor.bus}`, { defaultValue: sensor.bus })}
        {sensor.address ? ` · ${sensor.address}` : ""}
        {m?.supply ? ` · ${num(m.supply.min)}–${num(m.supply.max)} V` : ""}
      </p>
      {m?.power ? (
        <table className={sheet.table}>
          <caption className="visually-hidden">{t("sensors.powerCaption", { name: sensor.name })}</caption>
          <thead>
            <tr>
              <th scope="col">{t("sensors.mode")}</th>
              <th scope="col">{t("sensors.current")}</th>
            </tr>
          </thead>
          <tbody>
            {m.power.map((p, i) => (
              <tr key={p.mode}>
                <th scope="row">{plain(`sensors.modes.${m.id}.${i}`, { defaultValue: p.mode })}</th>
                <td>{currentText(p.currentMa, (v) => num(v))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={styles.note}>{t(m ? "sensors.noPower" : "sensors.noSheet")}</p>
      )}
      {m?.datasheet ? (
        <p className={styles.note}>
          {t("sensors.source", { where: [...new Set(m.power?.map((p) => p.where) ?? [])].join("; ") || "—" })}{" "}
          <a href={m.datasheet.url} target="_blank" rel="noreferrer">
            {m.datasheet.title}
          </a>
        </p>
      ) : null}
      {m && isModelledSensor(m.id) ? (
        <p className={sheet.links}>
          <Link to={`/sensors/${m.id}`}>{t("sensors.model")}</Link>
        </p>
      ) : null}
    </li>
  );
}
