import { useTranslation } from "react-i18next";
import { AP } from "@/domain/iot-radio";
import type { AirFrame } from "@/domain/iot-sim";
import styles from "./Iot.module.css";
import { airText } from "./radio-text";

const OUTCOMES = ["delivered", "signal", "collision", "queue", "channel", "size", "down"] as const;
const SHOWN = 30;

/** Línea T, T4.8: the last frames of the links by distance, one by one, each with its one outcome. */
export function FrameInspector({ frames, name }: { readonly frames: readonly AirFrame[]; readonly name: (id: string) => string }) {
  const { t } = useTranslation("integration");
  const who = (id: string) => (id === AP ? t("iot.sim.ap") : name(id));
  const counts = OUTCOMES.map((o) => [o, frames.filter((f) => f.outcome === o).length] as const).filter(([, n]) => n > 0);
  return (
    <>
      <h4 className={styles.sub}>{t("iot.radio.frames.title")}</h4>
      {frames.length ? (
        <>
          <p className={styles.note}>
            {t("iot.radio.frames.last", { n: frames.length })} {counts.map(([o, n]) => `${t(`iot.radio.why.${o}`)}: ${n}`).join(" · ")}
          </p>
          <ol className={styles.log} aria-label={t("iot.radio.frames.title")}>
            {frames
              .slice(-SHOWN)
              .reverse()
              .map((f, i) => (
                <li key={`${f.t}-${f.from}-${f.to}-${i}`} data-kind={f.outcome === "delivered" ? "deliver" : "lost"}>
                  <span className={styles.logT}>{t("iot.radio.seconds", { v: (f.t / 1000).toFixed(4) })}</span>
                  {t("iot.radio.frames.row", {
                    from: who(f.from),
                    to: who(f.to),
                    bytes: f.bytes,
                    air: airText(f.airtimeUs),
                    rssi: f.rssiDbm.toFixed(1),
                    per: (f.per * 100).toFixed(1),
                    attempt: f.attempt,
                    outcome: t(`iot.radio.why.${f.outcome}`),
                  })}
                </li>
              ))}
          </ol>
        </>
      ) : (
        <p className={styles.note}>{t("iot.radio.frames.empty")}</p>
      )}
    </>
  );
}
