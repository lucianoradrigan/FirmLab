import { EIGHT_N_ONE, formatName, UART_FIFO, type UartError, type UartFormat } from "@firmlab/sim-core/serial";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { MONITOR_BAUDS, type SerialMonitor } from "@/domain/emulator/serial-monitor";
import { MAX_BYTES, runExperiment, toCsv, toJson, type UartChip, type UartExperiment, type UartResult } from "@/domain/emulator/uart-lab";
import { lineFacts } from "@/domain/facts";
import { usePublishFacts } from "@/features/assistant/screen-context";
import { download } from "@/features/integration/views/download";
import { Button, ButtonRow } from "@/ui/Button";
import styles from "./Uart.module.css";

const ERRORS: readonly UartError[] = ["framing", "parity", "overrun", "break"];
const CHIPS: readonly UartChip[] = ["atmega328p", "stm32g474", "esp32s3"];
const FORMATS: readonly Omit<UartFormat, "baud">[] = [
  { dataBits: 8, parity: "none", stopBits: 1 },
  { dataBits: 8, parity: "even", stopBits: 1 },
  { dataBits: 8, parity: "odd", stopBits: 1 },
  { dataBits: 8, parity: "none", stopBits: 2 },
  { dataBits: 7, parity: "none", stopBits: 1 },
  { dataBits: 7, parity: "even", stopBits: 1 },
];
const SHOWN_ROWS = 40;
const hex = (v: number) => `0x${v.toString(16).toUpperCase().padStart(2, "0")}`;
const char = (v: number) => (v > 32 && v < 127 ? String.fromCharCode(v) : "·");

function FormatFields({ value, onChange }: { readonly value: UartFormat; readonly onChange: (f: UartFormat) => void }) {
  const { t } = useTranslation("emulator");
  const id = useId();
  const bauds = (MONITOR_BAUDS as readonly number[]).includes(value.baud) ? MONITOR_BAUDS : [...MONITOR_BAUDS, value.baud].sort((a, b) => a - b);
  const formats = FORMATS.some((f) => formatName({ ...f, baud: 1 }) === formatName(value)) ? FORMATS : [...FORMATS, value];
  return (
    <>
      <label className={styles.field} htmlFor={`${id}b`}>
        <span>{t("uart.panel.baud")}</span>
        <select id={`${id}b`} value={value.baud} onChange={(e) => onChange({ ...value, baud: Number(e.target.value) })}>
          {bauds.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
      </label>
      <label className={styles.field} htmlFor={`${id}f`}>
        <span>{t("uart.panel.format")}</span>
        <select
          id={`${id}f`}
          value={formatName(value)}
          onChange={(e) => {
            const f = formats.find((x) => formatName({ ...x, baud: 1 }) === e.target.value);
            if (f) onChange({ ...f, baud: value.baud });
          }}
        >
          {formats.map((f) => (
            <option key={formatName({ ...f, baud: 1 })}>{formatName({ ...f, baud: 1 })}</option>
          ))}
        </select>
      </label>
    </>
  );
}

/** The first frame on the line, its bits named, and where the receiver looked. */
function Wave({ result, label }: { readonly result: UartResult; readonly label: string }) {
  const { t } = useTranslation("emulator");
  const W = 720;
  const pad = 14;
  const until = result.bitUs * (result.bits.length + 0.6);
  const x = (us: number) => pad + (us / until) * (W - 2 * pad);
  const y = (level: number) => (level ? 38 : 78);
  let d = `M ${x(-0) - pad} ${y(1)}`;
  for (const e of result.trace.edges) {
    if (e.atUs > until) break;
    d += ` H ${x(e.atUs)} V ${y(e.level)}`;
  }
  d += ` H ${W}`;
  const samples = result.trace.samples.filter((s) => s.atUs <= until);
  return (
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- scrollable region: focusable so keyboard users can scroll it
    <div className={styles.scroll} dir="ltr" role="group" aria-label={label} tabIndex={0}>
      <svg className={styles.wave} viewBox={`0 0 ${W} 112`} aria-hidden="true">
        {result.bits.map((b) => (
          <g key={b.atUs}>
            <line className={styles.cell} x1={x(b.atUs)} x2={x(b.atUs)} y1={22} y2={90} />
            <text x={x(b.atUs + result.bitUs / 2)} y={14} textAnchor="middle">
              {b.kind === "data" ? `D${b.index}` : t(`uart.panel.bit.${b.kind}`)}
            </text>
            <text x={x(b.atUs + result.bitUs / 2)} y={106} textAnchor="middle">
              {b.level}
            </text>
          </g>
        ))}
        <path className={styles.line} d={d} />
        {samples.map((s) => (
          <circle key={s.atUs} className={s.level ? styles.high : styles.low} cx={x(s.atUs)} cy={y(s.level)} r={2.6} />
        ))}
      </svg>
    </div>
  );
}

/**
 * Línea T, T3.4: the line under a magnifier. The two ends start as the program and the monitor have
 * them; the student changes one, or stops reading, and sees which error comes out and why.
 */
export function UartPanel({ monitor, start }: { readonly monitor: SerialMonitor; /** Línea T, T6: how a lab opens it. */ readonly start?: Partial<UartExperiment> }) {
  const { t, i18n } = useTranslation("emulator");
  const live = useSyncExternalStore(monitor.subscribe, monitor.snapshot, monitor.snapshot);
  const [own, setOwn] = useState<{ readonly tx?: UartFormat; readonly rx?: UartFormat }>({});
  const [rest, setRest] = useState<Omit<UartExperiment, "tx" | "rx">>({ text: "Hola", drift: 0, chip: "atmega328p", reads: true, sendBreak: false, ...start });
  const tx = own.tx ?? live.board ?? EIGHT_N_ONE(live.monitor.baud);
  const rx = own.rx ?? live.monitor;
  const experiment = useMemo((): UartExperiment => ({ ...rest, tx, rx }), [rest, tx, rx]);
  const result = useMemo(() => runExperiment(experiment), [experiment]);
  usePublishFacts(lineFacts(experiment, result));
  const total = ERRORS.reduce((n, e) => n + result.counts[e], 0);
  const set = (over: Partial<typeof rest>) => setRest((r) => ({ ...r, ...over }));
  const number = (n: number, digits = 0) => n.toLocaleString(i18n.language, { maximumFractionDigits: digits });
  const bits = result.bits.map((b) => `${b.kind === "data" ? `D${b.index}` : t(`uart.panel.bit.${b.kind}`)} ${b.level}`).join(", ");
  return (
    <div className={styles.panel}>
      <p className={styles.note}>{t("uart.panel.intro")}</p>
      <div className={styles.ends}>
        <fieldset>
          <legend>{t("uart.panel.sender")}</legend>
          <label className={styles.field}>
            <span>{t("uart.panel.text")}</span>
            <input type="text" dir="ltr" value={rest.text} maxLength={MAX_BYTES} onChange={(e) => set({ text: e.target.value })} />
          </label>
          <FormatFields value={tx} onChange={(f) => setOwn((o) => ({ ...o, tx: f }))} />
          <label className={styles.field}>
            <span>{t("uart.panel.drift", { percent: number(rest.drift, 1) })}</span>
            <input type="range" min={-8} max={8} step={0.5} value={rest.drift} onChange={(e) => set({ drift: Number(e.target.value) })} />
          </label>
          <label className={styles.field}>
            <input type="checkbox" checked={rest.sendBreak} onChange={(e) => set({ sendBreak: e.target.checked })} />
            <span>{t("uart.panel.sendBreak")}</span>
          </label>
        </fieldset>
        <fieldset>
          <legend>{t("uart.panel.receiver")}</legend>
          <FormatFields value={rx} onChange={(f) => setOwn((o) => ({ ...o, rx: f }))} />
          <label className={styles.field}>
            <span>{t("uart.panel.chip")}</span>
            <select value={rest.chip} onChange={(e) => set({ chip: e.target.value as UartChip })}>
              {CHIPS.map((c) => (
                <option key={c} value={c}>
                  {t(`uart.panel.chips.${c}`, { fifo: UART_FIFO[c] })}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <input type="checkbox" checked={rest.reads} onChange={(e) => set({ reads: e.target.checked })} />
            <span>{t("uart.panel.reads")}</span>
          </label>
        </fieldset>
      </div>
      {result.bits.length ? (
        <>
          <Wave result={result} label={t("uart.panel.frame")} />
          <p className={styles.note}>
            {t("uart.panel.frameText", { value: hex(result.sent[0] ?? 0), us: number(result.bitUs, 2), bits })}
          </p>
        </>
      ) : null}
      <div role="status">
        <ul className={styles.counts}>
          {ERRORS.map((e) => (
            <li key={e}>
              {t(`uart.panel.error.${e}`)}: <strong>{result.counts[e]}</strong>
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          {total === 0
            ? t(result.same ? "uart.panel.clean" : "uart.panel.silent")
            : ERRORS.filter((e) => result.counts[e] > (e === "framing" ? result.counts.break : 0))
                .map((e) => t(`uart.panel.why.${e}`))
                .join(" ")}
        </p>
      </div>
      {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- scrollable region: focusable so keyboard users can scroll it */}
      <div className={styles.scroll} role="group" aria-label={t("uart.panel.received")} tabIndex={0}>
        <table className={styles.table}>
          <caption className="visually-hidden">{t("uart.panel.received")}</caption>
          <thead>
            <tr>
              {(["n", "at", "value", "char", "errors"] as const).map((c) => (
                <th key={c} scope="col">
                  {t(`uart.panel.column.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.slice(0, SHOWN_ROWS).map((b) => (
              <tr key={b.n}>
                <td>{b.n}</td>
                <td>{number(b.atUs, 1)}</td>
                <td>{hex(b.value)}</td>
                <td>{char(b.value)}</td>
                <td>{[...b.errors.map((e) => t(`uart.panel.error.${e}`)), ...(b.lost ? [t("uart.panel.lost")] : [])].join(", ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.rows.length > SHOWN_ROWS ? <p className={styles.note}>{t("uart.panel.more", { shown: SHOWN_ROWS, total: result.rows.length })}</p> : null}
      <ButtonRow>
        <Button onClick={() => download("uart.csv", toCsv(result), "text/csv")}>{t("uart.panel.csv")}</Button>
        <Button onClick={() => download("uart.json", toJson(experiment, result), "application/json")}>{t("uart.panel.json")}</Button>
        <Button onClick={() => setOwn({})}>{t("uart.panel.restore")}</Button>
      </ButtonRow>
    </div>
  );
}
