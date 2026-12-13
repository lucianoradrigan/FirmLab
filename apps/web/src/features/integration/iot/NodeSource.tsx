import { isModelledSensor, SENSOR_CHANNELS, type SensorModelEngine } from "@firmlab/sim-core/sensors";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { NodeReading } from "@/domain/iot-sim";
import { isModelEvent } from "@/domain/sensor-models";
import { startEngine } from "@/features/sensors/engine";
import { useModelText } from "@/features/sensors/ModelCard";
import { type LoadedSensorModel, SENSOR_MODELS, sortModels } from "@/platform/sensor-model-registry";
import shared from "../Integration.module.css";
import styles from "./Iot.module.css";

/** The telemetry fields a model can fill, by the magnitude that fills them. */
const FIELDS: Readonly<Record<string, keyof NodeReading>> = { temp: "temperature_c", hum: "humidity_pct", press: "pressure_hpa", acc_z: "acc_z_g" };

/** The models a virtual node can publish from: those that give at least one telemetry field. */
export function nodeModels(): readonly LoadedSensorModel[] {
  return sortModels([...SENSOR_MODELS.values()].filter((m) => m.model.magnitudes.some((g) => g.nombre in FIELDS)));
}

/** A model's reading as the node's telemetry, its other magnitudes at their usual values. */
export function nodeSource(engine: SensorModelEngine, sensor: string): (tMs: number) => NodeReading {
  if (isModelledSensor(sensor)) engine.setBase(Object.fromEntries(SENSOR_CHANNELS[sensor].magnitudes.map((m) => [m.name, m.initial])));
  return (tMs) => {
    const values = engine.sample(tMs / 1000).values;
    const out: NodeReading = {};
    for (const [name, field] of Object.entries(FIELDS)) {
      const v = values[name];
      if (v !== undefined) out[field] = v;
    }
    return out;
  };
}

/**
 * Where a virtual sensor node's data come from (Etapa 17.4): the made-up wave, or a sensor model
 * (with its event button when it answers one). `onEngine` gives the parent the running engine.
 */
export function NodeSource({
  name,
  chosen,
  engine,
  onChoose,
}: {
  readonly name: string;
  readonly chosen: string | null;
  readonly engine: SensorModelEngine | null;
  readonly onChoose: (model: LoadedSensorModel | null, engine: SensorModelEngine | null) => void;
}) {
  const { t } = useTranslation("sensors");
  const text = useModelText();
  const [failed, setFailed] = useState(false);
  const models = nodeModels();
  const event = engine?.event ?? null;
  return (
    <div className={styles.nodeSource}>
      <label className={shared.field}>
        <span>{t("node.label", { name })}</span>
        <select
          value={chosen ?? ""}
          onChange={(e) => {
            const loaded = models.find((m) => m.model.id === e.target.value) ?? null;
            if (!loaded) {
              onChoose(null, null);
              return;
            }
            startEngine(loaded).then(
              (engine) => {
                setFailed(false);
                onChoose(loaded, engine);
              },
              () => setFailed(true),
            );
          }}
        >
          <option value="">{t("node.wave")}</option>
          {models.map((m) => (
            <option key={m.model.id} value={m.model.id}>
              {text(m.model.nombre)}
            </option>
          ))}
        </select>
      </label>
      {failed ? <p role="alert">{t("error")}</p> : null}
      {event ? (
        <button type="button" className={shared.secondary} onClick={() => engine?.trigger()}>
          {isModelEvent(event) ? t(`events.${event}`) : t("events.other", { event })}
        </button>
      ) : null}
    </div>
  );
}
