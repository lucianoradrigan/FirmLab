import type { I2cLogEntry } from "@firmlab/sim-core/protocol";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatMs, hex2, hexBytes, I2C_LOG_LIMITS, type I2cLogLimit, type I2cLogState, i2cLogAddresses, visibleI2cLog } from "@/domain/emulator/i2c-log";
import styles from "./timing.module.css";

export interface I2cLogProps {
  readonly log: I2cLogState;
  /** A device's name by address ("BME688"), for the filter and the rows. */
  readonly names: Readonly<Record<number, string>>;
}

/**
 * Etapa 18.6: the I²C transactions of the run, newest last: simulated time, address, read or
 * write, register, ACK or NACK (colour, icon and word), bytes. A device filter and a row limit.
 * A list, not a wide table: at 390 px each row wraps instead of scrolling sideways.
 */
export function I2cLog({ log, names }: I2cLogProps) {
  const { t } = useTranslation("emulator");
  const [address, setAddress] = useState<number | null>(null);
  const [limit, setLimit] = useState<I2cLogLimit>(50);
  const deviceId = useId();
  const limitId = useId();
  const rows = visibleI2cLog(log.entries, address, limit);
  const nacks = log.entries.filter((e) => !e.ack).length;
  const label = (a: number) => (names[a] ? `${names[a]} (${hex2(a)})` : hex2(a));

  return (
    <details className={styles.log} open>
      <summary>
        {t("i2cLog.title")} <span className={styles.count}>{t("i2cLog.count", { count: log.entries.length + log.dropped, nacks })}</span>
      </summary>
      <div className={styles.controls}>
        <label htmlFor={deviceId}>{t("i2cLog.device")}</label>
        <select id={deviceId} value={address ?? ""} onChange={(e) => setAddress(e.target.value === "" ? null : Number(e.target.value))}>
          <option value="">{t("i2cLog.all")}</option>
          {i2cLogAddresses(log.entries).map((a) => (
            <option key={a} value={a}>
              {label(a)}
            </option>
          ))}
        </select>
        <label htmlFor={limitId}>{t("i2cLog.limit")}</label>
        <select id={limitId} value={limit} onChange={(e) => setLimit(Number(e.target.value) as I2cLogLimit)}>
          {I2C_LOG_LIMITS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      {rows.length === 0 ? (
        <p className={styles.empty}>{t("i2cLog.empty")}</p>
      ) : (
        <ol className={styles.rows} aria-label={t("i2cLog.title")}>
          {rows.map((e, i) => (
            <Row key={`${e.at}-${i}`} entry={e} name={label(e.address)} />
          ))}
        </ol>
      )}
      {log.dropped > 0 ? <p className={styles.empty}>{t("i2cLog.dropped", { count: log.dropped })}</p> : null}
    </details>
  );
}

function Row({ entry: e, name }: { readonly entry: I2cLogEntry; readonly name: string }) {
  const { t } = useTranslation("emulator");
  const data = e.op === "write" && e.reg !== null ? e.bytes.slice(1) : e.bytes;
  return (
    <li className={styles.row} data-ack={e.ack ? "ack" : "nack"}>
      <span className={styles.time}>{t("i2cLog.ms", { ms: formatMs(e.at) })}</span>
      <span className={styles.addr}>{name}</span>
      <span className={styles.op}>{t(e.op === "write" ? "i2cLog.write" : "i2cLog.read")}</span>
      {e.reg !== null ? <span className={styles.reg}>{t("i2cLog.reg", { reg: hex2(e.reg) })}</span> : null}
      <span className={styles.ack}>
        <span aria-hidden="true">{e.ack ? "✓" : "✕"}</span> {t(e.ack ? "i2cLog.ack" : "i2cLog.nack")}
      </span>
      {data.length > 0 ? <span className={styles.bytes}>{hexBytes(data)}</span> : null}
    </li>
  );
}
