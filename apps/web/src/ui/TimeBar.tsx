import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ButtonRow } from "./Button";
import styles from "./TimeBar.module.css";

// Línea T, T1.4: a run in time. Pause it, run it slower or faster, and go back over its last minute.
// It says what is true: the past is a recording (looking at it does not undo the program), whether
// the program goes on meanwhile, and the speed the engine reaches, not only the one asked for.

export const RATES = [0.1, 0.25, 0.5, 1, 2, 4] as const;
const READ_MS = 100;
/** The slider counts back from the present (0), one arrow key at a time; it ends at the present. */
const STEP_MS = 50;

export interface TimeReading {
  /** Simulated ms: what can be gone over, and the instant shown. */
  readonly from: number;
  readonly to: number;
  readonly at: number;
  readonly live: boolean;
}

export interface TimeBarProps {
  /** What the engine lets the page do; null: it did not say. */
  readonly capabilities: { readonly pause: boolean; readonly rate: { readonly min: number; readonly max: number } | null } | null;
  readonly running: boolean;
  /** Asked for: 0 is paused. */
  readonly rate: number;
  /** Reached in the last second, when the engine measured it. */
  readonly achieved: number | null;
  readonly read: () => TimeReading;
  readonly onRate: (rate: number) => void;
  readonly onSeek: (at: number) => void;
  readonly onLive: () => void;
}

export function TimeBar(props: TimeBarProps) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const { read } = props;
  const [now, setNow] = useState<TimeReading>(() => read());
  useEffect(() => {
    const timer = window.setInterval(() => setNow((b) => {
      const n = read();
      return n.from === b.from && n.to === b.to && n.at === b.at && n.live === b.live ? b : n;
    }), READ_MS);
    return () => window.clearInterval(timer);
  }, [read]);
  // The rate to go on at after a pause.
  const [last, setLast] = useState(props.rate || 1);
  if (props.rate !== 0 && props.rate !== last) setLast(props.rate);

  const number = (n: number, digits: number) => n.toLocaleString(i18n.language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const times = (r: number) => `${r.toLocaleString(i18n.language, { maximumFractionDigits: 2 })}×`;
  const paused = props.rate === 0;
  const caps = props.capabilities;
  const ago = Math.max(0, now.to - now.at) / 1000;
  const seek = (at: number) => {
    if (at > now.to - STEP_MS / 2) props.onLive();
    else props.onSeek(at);
    setNow(read());
  };
  const canGoBack = now.to > now.from;
  const where = now.live ? t("ui.time.live") : t("ui.time.past", { seconds: number(ago, 1) });
  const program = !props.running ? t("ui.time.ended") : paused ? t("ui.time.paused") : t("ui.time.running");

  return (
    <div className={styles.bar} role="group" aria-label={t("ui.time.label")}>
      <ButtonRow>
        {caps?.pause ? (
          <Button disabled={!props.running} onClick={() => props.onRate(paused ? last : 0)}>
            {paused ? t("ui.time.resume") : t("ui.time.pause")}
          </Button>
        ) : null}
        <Button pressed={now.live} onClick={() => { props.onLive(); setNow(read()); }}>
          {t("ui.time.goLive")}
        </Button>
        {caps?.rate ? (
          <label className={styles.rate}>
            <span>{t("ui.time.speed")}</span>
            <select value={last} disabled={!props.running} onChange={(e) => (paused ? setLast(Number(e.target.value)) : props.onRate(Number(e.target.value)))}>
              {RATES.filter((r) => caps.rate && r >= caps.rate.min && r <= caps.rate.max).map((r) => (
                <option key={r} value={r}>
                  {times(r)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <span className={styles.speed}>{props.running && !paused && props.achieved !== null ? t("ui.time.achieved", { asked: times(props.rate), got: times(props.achieved) }) : ""}</span>
      </ButtonRow>
      <div className={styles.track}>
        <label htmlFor={id}>{t("ui.time.scrub")}</label>
        <input
          id={id}
          type="range"
          min={-Math.max(STEP_MS, Math.floor((now.to - now.from) / STEP_MS) * STEP_MS)}
          max={0}
          step={STEP_MS}
          value={now.live ? 0 : -Math.round((now.to - now.at) / STEP_MS) * STEP_MS}
          disabled={!canGoBack}
          aria-valuetext={where}
          onChange={(e) => seek(now.to + Number(e.target.value))}
        />
      </div>
      <p className={styles.where} role="status">
        <strong>{now.live ? where : t("ui.time.pastShort")}</strong>
        {now.live ? null : <span aria-hidden="true"> {t("ui.time.ago", { seconds: number(ago, 1) })}</span>}
        {" · "}
        {program}
        {now.live ? null : ` ${t("ui.time.recorded")}`}
      </p>
      {props.running && caps && !caps.pause ? <p className={styles.why}>{t("ui.time.cannot")}</p> : null}
      {props.running && !caps ? <p className={styles.why}>{t("ui.time.unknown")}</p> : null}
    </div>
  );
}
