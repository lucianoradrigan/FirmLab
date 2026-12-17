import type { PowerSnapshot } from "@firmlab/sim-core";
import type { TimingMode } from "@firmlab/sim-core/sensors";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { batteryHours, digitsFor, spanOf } from "@/features/board/power/power-budget";
import { useChipContent } from "@/features/chip/hooks/use-chip-content";
import { useNumber } from "@/features/chip/hooks/use-format";
import { currentIn } from "@/features/chip/logic/sensor-sheets";
import { useModuleText } from "@/features/integration/module-text";
import { MODULES } from "@/platform/module-registry";
import { type DelayMode, DELAY_MODES, meter, type MeterRow } from "./power-meter";
import styles from "./power-meter.module.css";

export interface PowerMeterProps {
  readonly mcu: string;
  readonly snapshot: PowerSnapshot;
  /** The sensors' timing: in ideal timing a measurement takes no time, so it costs nothing. */
  readonly timing: TimingMode | null;
}

const sensorModes = (model: string) => MODULES.get(model)?.power;

/**
 * Etapa 18.9: what the run would draw. The engine counts the simulated time of each CPU mode and
 * each sensor state; the datasheets' figures turn it into an average current and a battery life.
 * Suspends on the chip's content (its mode names in the language on screen).
 */
export function PowerMeter({ mcu, snapshot, timing }: PowerMeterProps) {
  const { t } = useTranslation("emulator");
  const { t: tc } = useTranslation("chip");
  const plainC = tc as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
  const plain = t as unknown as (key: string, options?: Readonly<Record<string, unknown>>) => string;
  const num = useNumber();
  const text = useModuleText();
  const chip = useChipContent(mcu);
  const [delay, setDelay] = useState<DelayMode>("modem-sleep");
  const [capacity, setCapacity] = useState("2000");
  const capacityId = useId();
  const wasm = snapshot.parts.some((p) => p.key === "cpu" && p.model === "wasm");
  const m = meter({ snapshot, chipModes: chip.power, sensorModes, delay });

  const ma = (v: number) => {
    const c = currentIn(v);
    return `${num(c.value, digitsFor(c.value))} ${c.unit}`;
  };
  const seconds = (ms: number) => t("power.seconds", { value: num(ms / 1000, ms < 10_000 ? 2 : 1) });
  const mAh = Number(capacity.replace(",", "."));
  const hours = mAh > 0 ? batteryHours(mAh, m.averageMa) : null;
  const life = (() => {
    if (hours === null || !Number.isFinite(hours)) return "—";
    const span = spanOf(hours);
    return plain(`power.span.${span.unit}`, { value: num(span.value, span.value < 10 ? 1 : 0) });
  })();
  const rowName = (model: string, row: MeterRow) => {
    // The ESP32-S3 labs: running and waiting can be the same chip mode, so say which one it is.
    if (row.name.kind === "chip") return model === "wasm" ? `${plain(`power.wasmStates.${row.state}`, { defaultValue: row.state })} · ${row.name.name}` : row.name.name;
    if (row.name.kind === "module") return plainC(`sensors.modes.${model}.${row.name.index}`, { defaultValue: sensorModes(model)?.[row.name.index]?.mode ?? row.state });
    return plain(`power.states.${row.state}`, { defaultValue: row.state });
  };

  return (
    <details className={styles.meter} open>
      <summary>
        {t("power.title")} <span className={styles.count}>{ma(m.averageMa)}</span>
      </summary>
      <p className={styles.explain}>{t("power.intro")}</p>
      {wasm ? (
        <fieldset className={styles.delay}>
          <legend>{t("power.delay.title")}</legend>
          <div className={styles.options}>
            {DELAY_MODES.map((d) => (
              <label key={d} className={styles.option} data-checked={delay === d || undefined}>
                <input type="radio" name="power-delay" value={d} checked={delay === d} onChange={() => setDelay(d)} />
                {t(`power.delay.${d}`)}
              </label>
            ))}
          </div>
          <p className={styles.explain}>{t(`power.delay.explain.${delay}`)}</p>
        </fieldset>
      ) : null}
      <dl className={styles.figures}>
        <div>
          <dt>{t("power.average")}</dt>
          <dd>
            {m.partial ? t("power.atLeast", { value: ma(m.averageMa) }) : ma(m.averageMa)}
          </dd>
        </div>
        <div>
          <dt>{t("power.simulated")}</dt>
          <dd>{seconds(m.ms)}</dd>
        </div>
        <div>
          <dt>
            <label htmlFor={capacityId}>{t("power.battery")}</label>
          </dt>
          <dd className={styles.battery}>
            <input id={capacityId} inputMode="decimal" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
            <span>{t("power.mah")}</span>
            <span aria-live="polite">→ {life}</span>
          </dd>
        </div>
      </dl>
      {m.parts.map((part) => (
        <section key={part.key} className={styles.part} aria-labelledby={`${capacityId}-${part.key}`}>
          <h4 id={`${capacityId}-${part.key}`}>
            {part.cpu ? chip.about.name : `${text.name(part.model)} (${part.key.slice(4)})`}
            <span className={styles.count}> · {ma(part.averageMa)}</span>
          </h4>
          <ul className={styles.rows}>
            {part.rows.map((row) => (
              <li key={row.state} className={styles.row} data-known={row.figure ? undefined : "no"}>
                <span className={styles.name}>{rowName(part.model, row)}</span>
                <span className={styles.bar} aria-hidden="true">
                  <span style={{ inlineSize: `${Math.max(row.share * 100, row.ms > 0 ? 1 : 0)}%` }} />
                </span>
                <span className={styles.time}>
                  {t("power.timeShare", { time: seconds(row.ms), share: num(row.share * 100, 1) })}
                </span>
                <span className={styles.current}>
                  {row.figure
                    ? row.perEntry
                      ? t("power.perEntry", { count: row.entries, value: ma(row.figure.ma) })
                      : `${ma(row.figure.ma)}${row.figure.isMax ? ` ${t("power.max")}` : ""}${row.upper ? ` ${t("power.upper")}` : ""}`
                    : t("power.noFigure")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <ul className={styles.notes}>
        {m.partial ? <li>{t("power.notes.partial")}</li> : null}
        {m.leansHigh ? <li>{t("power.notes.leansHigh")}</li> : null}
        {timing === "ideal" ? <li>{t("power.notes.ideal")}</li> : null}
        <li>{t(wasm ? "power.notes.leftOutWasm" : "power.notes.leftOutAvr")}</li>
      </ul>
      <p className={styles.explain}>
        <Link to="/boards/power">{t("power.calculator")}</Link>
      </p>
    </details>
  );
}
