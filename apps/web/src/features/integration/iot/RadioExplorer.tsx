import { environment, linkBudget, LORA_BANDWIDTHS, type LoraMode, loraProfile, PROFILES, type RadioProfile, type RadioProfileId, rangeM, SPREADING_FACTORS } from "@firmlab/sim-core/rf";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import shared from "../Integration.module.css";
import { EnvironmentFields } from "./EnvironmentFields";
import styles from "./Iot.module.css";
import { airText, distanceText } from "./radio-text";
import { RangeChart } from "./RangeChart";

const IDS: readonly RadioProfileId[] = ["lora", "wifi-b-1m", "wifi-n-mcs7", "espnow-1m", "ble-1m", "ble-coded-125k"];
const CODINGS = [5, 6, 7, 8] as const;
const pick = <T extends string | number>(list: readonly T[], v: string, or: T): T => list.find((x) => String(x) === v) ?? or;

/**
 * Línea T, T4.7 and T4.8: any of the course's radios at any distance, LoRa among them: only a
 * calculation. It sends nothing, and LoRa is not one of a project's links.
 */
export function RadioExplorer({ start }: { readonly start?: { readonly mode: LoraMode; readonly env: string; readonly distanceM: number; readonly bytes: number } }) {
  const { t, i18n } = useTranslation("integration");
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  const [id, setId] = useState<RadioProfileId>("lora");
  const [mode, setMode] = useState<LoraMode>(start?.mode ?? { sf: 7, bandwidthHz: 125_000, cr: 5 });
  const [env, setEnv] = useState(environment(start?.env ?? "outdoor"));
  const [distanceM, setDistance] = useState(start?.distanceM ?? 1000);
  const [bytes, setBytes] = useState(start?.bytes ?? 24);
  const profile: RadioProfile | null = id === "lora" ? loraProfile(mode) : PROFILES[id];
  const b = profile ? linkBudget(profile, env, { distanceM, bytes }) : null;
  return (
    <div className={styles.sim}>
      <p className={styles.note}>{t("iot.radio.explorer.note")}</p>
      <div className={styles.row}>
        <label className={shared.field}>
          <span>{t("iot.radio.explorer.radio")}</span>
          <select value={id} onChange={(e) => setId(pick(IDS, e.target.value, id))}>
            {IDS.map((x) => (
              <option key={x} value={x}>
                {t(`iot.radio.profiles.${x}`)}
              </option>
            ))}
          </select>
        </label>
        {id === "lora" ? (
          <>
            <label className={shared.field}>
              <span>{t("iot.radio.explorer.sf")}</span>
              <select value={mode.sf} onChange={(e) => setMode({ ...mode, sf: pick(SPREADING_FACTORS, e.target.value, mode.sf) })}>
                {SPREADING_FACTORS.map((sf) => (
                  <option key={sf} value={sf}>
                    SF{sf}
                  </option>
                ))}
              </select>
            </label>
            <label className={shared.field}>
              <span>{t("iot.radio.explorer.bw")}</span>
              <select value={mode.bandwidthHz} onChange={(e) => setMode({ ...mode, bandwidthHz: pick(LORA_BANDWIDTHS, e.target.value, mode.bandwidthHz) })}>
                {LORA_BANDWIDTHS.map((bw) => (
                  <option key={bw} value={bw}>
                    {bw / 1000} kHz
                  </option>
                ))}
              </select>
            </label>
            <label className={shared.field}>
              <span>{t("iot.radio.explorer.cr")}</span>
              <select value={mode.cr} onChange={(e) => setMode({ ...mode, cr: pick(CODINGS, e.target.value, mode.cr) })}>
                {CODINGS.map((cr) => (
                  <option key={cr} value={cr}>
                    4/{cr}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
        <label className={`${shared.field} ${styles.number}`}>
          <span>{t("iot.radio.explorer.bytes")}</span>
          <input type="number" min={1} max={250} value={bytes} onChange={(e) => setBytes(Math.min(250, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
        </label>
        <EnvironmentFields env={env} onChange={setEnv} />
        <label className={`${shared.field} ${styles.wide}`}>
          <span>{t("iot.radio.explorer.distance", { d: distanceText(distanceM) })}</span>
          <input type="range" min={0} max={5} step={0.05} value={Math.log10(distanceM)} aria-valuetext={distanceText(distanceM)} onChange={(e) => setDistance(Number((10 ** Number(e.target.value)).toPrecision(3)))} />
        </label>
      </div>
      {profile && b ? (
        <>
          <p className={styles.note} role="status">
            {t("iot.radio.explorer.result", {
              air: airText(b.airtimeUs),
              rssi: b.rssiDbm.toFixed(1),
              margin: b.marginDb.toFixed(1),
              snr: b.snrDb.toFixed(1),
              per: (b.per * 100).toFixed(1),
              range: distanceText(rangeM(profile, env)),
            })}
          </p>
          <RangeChart profile={profile} env={env} bytes={bytes} at={b} />
          <details>
            <summary>{t("iot.radio.explorer.sources")}</summary>
            <ul className={styles.cites}>
              {profile.cite.map((c) => (
                <li key={c.what.en}>
                  {c.what[lang]}: {c.where}
                  {c.verified ? "" : ` · ${t("iot.radio.explorer.unverified")}`}
                </li>
              ))}
              <li>{t("iot.radio.explorer.illustrative", { slope: profile.slopeDb, nf: profile.noiseFigureDb })}</li>
            </ul>
          </details>
        </>
      ) : (
        <p className={styles.note} role="status">
          {t("iot.radio.explorer.noData")}
        </p>
      )}
    </div>
  );
}
