import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { IotState } from "@/domain/iot";
import { LORA_SCENARIO, type ScenarioId, scenarioNetwork, SCENARIOS } from "@/domain/iot-scenarios";
import shared from "../Integration.module.css";
import { IotSimulation } from "./IotSimulation";
import styles from "./Iot.module.css";
import { RadioExplorer } from "./RadioExplorer";
import { RadioMap } from "./RadioMap";

/** Línea T, T4.9: a scenario running on its own, with its map: the project is not touched. */
function Scenario({ id }: { readonly id: Exclude<ScenarioId, "lora"> }) {
  const [iot, setIot] = useState<IotState>(scenarioNetwork[id]);
  return (
    <>
      <RadioMap iot={iot} onChange={setIot} />
      <IotSimulation iot={iot} live={false} />
    </>
  );
}

/** The radio explorer and the five scenarios, beside the project's own network. */
export function RadioLab() {
  const { t } = useTranslation("integration");
  const [open, setOpen] = useState(false);
  const [id, setId] = useState<ScenarioId | "explorer">("explorer");
  return (
    <details className={styles.card} onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)}>
      <summary>{t("iot.radio.lab")}</summary>
      {open ? (
        <div className={styles.sim}>
          <p className={styles.note}>{t("iot.radio.labHint")}</p>
          <label className={shared.field}>
            <span>{t("iot.radio.scenario")}</span>
            <select value={id} onChange={(e) => setId(SCENARIOS.find((s) => s === e.target.value) ?? "explorer")}>
              <option value="explorer">{t("iot.radio.explorer.name")}</option>
              {SCENARIOS.map((s) => (
                <option key={s} value={s}>
                  {t(`iot.radio.scenarios.${s}.name`)}
                </option>
              ))}
            </select>
          </label>
          {id === "explorer" ? null : <p>{t(`iot.radio.scenarios.${id}.text`)}</p>}
          {id === "explorer" ? <RadioExplorer key={id} /> : id === "lora" ? <RadioExplorer key={id} start={LORA_SCENARIO} /> : <Scenario key={id} id={id} />}
        </div>
      ) : null}
    </details>
  );
}
