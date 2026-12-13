import { type ModelledSensor, type ModelReading, SCENARIO_EVENTS, SENSOR_CHANNELS } from "@firmlab/sim-core/sensors";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { isMagnitude, isModelEvent, isScenario, isTableInput } from "@/domain/sensor-models";
import { getSensorModel, type LoadedSensorModel, modelsFor } from "@/platform/sensor-model-registry";
import { Button, ButtonRow } from "@/ui/Button";
import { calibrationOf } from "./engine";
import { LiveChart } from "./LiveChart";
import { ModelCard, useModelText } from "./ModelCard";
import { usePinnedModel } from "./pinned-model";
import styles from "./sensors.module.css";
import { useModelPlayer } from "./use-model-player";

export type SensorCalibration = ReturnType<typeof calibrationOf>;

export interface SensorSourceProps {
  readonly sensor: ModelledSensor;
  /** The sensor's name on screen ("BME688 at 0x77"). */
  readonly label: string;
  /** The manual control: the slider the panel always had. */
  readonly manual: ReactNode;
  /** The manual values, by magnitude (temp, acc_x…): the base of noise and responses. */
  readonly base: Readonly<Record<string, number>>;
  /** Each reading of a model, with its chip's calibration when it has one. */
  readonly onReading: (reading: ModelReading, calibration: SensorCalibration) => void;
  /** Back to manual: the panel sends its slider's value again. */
  readonly onManual?: () => void;
}

/**
 * Where a sensor's data comes from: the manual slider, or one of the sensor's models (a capture
 * replayed, noise and drift, a response to an event, a measured relation), with where it comes
 * from, how good it is, play/pause/restart, its event buttons and a live chart. A guided step can
 * fix the model; then the choice is locked and says so.
 */
export function SensorSource({ sensor, label, manual, base, onReading, onManual }: SensorSourceProps) {
  const { t } = useTranslation("sensors");
  const text = useModelText();
  const id = useId();
  const models = modelsFor(sensor);
  const pin = usePinnedModel();
  const pinned = pin ? getSensorModel(pin.model) : undefined;
  const locked = pinned?.model.sensor === sensor ? pinned : undefined;
  const [mode, setMode] = useState<"manual" | "model">("manual");
  const [chosen, setChosen] = useState<string | null>(null);
  const current: LoadedSensorModel | null = locked ?? (mode === "model" ? (models.find((m) => m.model.id === chosen) ?? models[0] ?? null) : null);

  if (!models.length) return <>{manual}</>;
  return (
    <fieldset className={styles.source}>
      <legend className={styles.legend}>{t("source.legend", { sensor: label })}</legend>
      {locked ? (
        <p className={styles.pinned} role="note">
          {t("source.pinned", { sensor: sensor.toUpperCase(), scenario: scenarioText(locked.scenario, t) })}
        </p>
      ) : (
        <div className={styles.modes} role="radiogroup" aria-label={t("source.mode")}>
          {(["manual", "model"] as const).map((m) => (
            <label key={m} className={styles.mode}>
              <input
                type="radio"
                name={`${id}-mode`}
                value={m}
                checked={mode === m}
                onChange={() => {
                  setMode(m);
                  if (m === "manual") onManual?.();
                }}
              />
              {t(`source.${m}`)}
            </label>
          ))}
        </div>
      )}
      {current ? (
        <ModelSource
          key={`${current.model.id}-${pin?.seed ?? ""}`}
          loaded={current}
          seed={locked ? pin?.seed : undefined}
          base={base}
          onReading={onReading}
          picker={
            locked ? null : (
              <label className={styles.field}>
                <span>{t("source.pick")}</span>
                <select value={current.model.id} onChange={(e) => setChosen(e.target.value)}>
                  {models.map((m) => (
                    <option key={m.model.id} value={m.model.id}>
                      {text(m.model.nombre)}
                    </option>
                  ))}
                </select>
              </label>
            )
          }
        />
      ) : (
        manual
      )}
    </fieldset>
  );
}

function scenarioText(scenario: string | null, t: ReturnType<typeof useTranslation<"sensors">>["t"]): string {
  if (!scenario) return "—";
  return isScenario(scenario) ? t(`scenarios.${scenario}`) : scenario;
}

function ModelSource({
  loaded,
  seed,
  base,
  onReading,
  picker,
}: {
  readonly loaded: LoadedSensorModel;
  readonly seed: number | undefined;
  readonly base: Readonly<Record<string, number>>;
  readonly onReading: SensorSourceProps["onReading"];
  readonly picker: ReactNode;
}) {
  const { t } = useTranslation("sensors");
  const calibration = calibrationOf(loaded);
  const player = useModelPlayer(loaded, {
    base,
    ...(seed === undefined ? {} : { seed }),
    onReading: (r) => onReading(r, calibration),
  });
  const { model } = loaded;
  const channels = SENSOR_CHANNELS[model.sensor as ModelledSensor].magnitudes;
  const series = model.magnitudes.map((m) => ({
    name: m.nombre,
    label: isMagnitude(m.nombre) ? t(`magnitudes.${m.nombre}`) : m.nombre,
    unit: m.unidad,
  }));
  const event = model.tipo === "respuesta" ? eventOf(model.parametros, loaded.scenario) : null;
  const range = model.tipo === "tabla" ? tableRange(model.parametros) : null;
  return (
    <div className={styles.model}>
      {picker}
      <ModelCard loaded={loaded} />
      {/* Etapa 17.6: the sensor's page, with the wizard for a model of one's own. */}
      <a href={`#/sensors/${model.sensor}`}>{t("link")}</a>
      {player.status === "loading" ? <p role="status">{t("loading")}</p> : null}
      {player.status === "error" ? <p role="alert">{t("error")}</p> : null}
      <ButtonRow aria-label={t("controls.label")}>
        <Button pressed={player.playing} onClick={player.playing ? player.pause : player.play} disabled={player.status !== "ready"}>
          {player.playing ? t("controls.pause") : t("controls.play")}
        </Button>
        <Button onClick={player.restart} disabled={player.status !== "ready"}>
          {t("controls.restart")}
        </Button>
        {event !== null ? (
          <Button onClick={player.trigger} disabled={!player.playing}>
            {isModelEvent(event) ? t(`events.${event}`) : t("events.other", { event })}
          </Button>
        ) : null}
        <span className={styles.clock} role="timer">
          {t("controls.time", { s: player.t.toFixed(1) })}
        </span>
      </ButtonRow>
      {range ? (
        <label className={styles.field}>
          <span>
            {t("input", {
              name: isTableInput(range.name) ? t(`inputs.${range.name}`) : range.name,
              value: player.input.toFixed(0),
              unit: range.unit,
            })}
          </span>
          <input
            type="range"
            min={range.min}
            max={range.max}
            step={(range.max - range.min) / 360}
            value={player.input}
            onChange={(e) => player.setInput(Number(e.target.value))}
          />
        </label>
      ) : null}
      {model.tipo === "ruido-deriva" || model.tipo === "respuesta" ? (
        <p className={styles.muted}>
          {t("baseNote", {
            values: channels
              .filter((c) => base[c.name] !== undefined && model.magnitudes.some((m) => m.nombre === c.name))
              .map((c) => `${isMagnitude(c.name) ? t(`magnitudes.${c.name}`) : c.name} ${base[c.name]} ${c.unit}`)
              .join(", "),
          })}
        </p>
      ) : null}
      <LiveChart series={series} history={player.history} />
    </div>
  );
}

/** The event a response model answers: its own, or its scenario's (as sim-core's engine decides). */
function eventOf(params: unknown, scenario: string | null): string {
  if (params && typeof params === "object" && "evento" in params && typeof params.evento === "string") return params.evento;
  return SCENARIO_EVENTS[scenario ?? ""] ?? "evento";
}

function tableRange(params: unknown): { name: string; unit: string; min: number; max: number } | null {
  if (!params || typeof params !== "object" || !("entrada" in params) || !("puntos" in params)) return null;
  const entrada = params.entrada as { nombre: string; unidad: string; min?: number; max?: number };
  const xs = (params.puntos as number[][]).map((p) => p[0] ?? 0);
  return { name: entrada.nombre, unit: entrada.unidad, min: entrada.min ?? Math.min(...xs), max: entrada.max ?? Math.max(...xs) };
}
