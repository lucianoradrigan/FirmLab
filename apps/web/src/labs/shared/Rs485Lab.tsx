import { RS485_CHAR_BITS, rs485, type Release, type Rs485Char, type Rs485Result, type Rs485Setup } from "@firmlab/sim-core/serial";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { rs485Facts } from "@/domain/facts";
import { usePublishFacts } from "@/features/assistant/screen-context";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { ScrollBox } from "@/ui/ScrollBox";
import { Switch } from "@/ui/Switch";
import styles from "./bus.module.css";

const BAUDS = [9600, 19200, 115200] as const;
const RELEASES: readonly Release[] = ["write", "empty", "sent", "delay"];
const DELAY_US = 2000;
const hex = (v: number) => v.toString(16).toUpperCase().padStart(2, "0");
const LEFT = 92;
const PX = 3;

/** Who drives, the pair, and each character as its reader got it. */
function Pair({ result }: { readonly result: Rs485Result }) {
  const { t } = useTranslation("labs-shared");
  const last = result.spans.at(-1)?.to ?? 0;
  const width = LEFT + last * PX + 12;
  const x = (bit: number) => LEFT + bit * PX;
  const drive = (who: "master" | "slave", y: number, span: readonly [number, number] | null) => (
    <>
      <text x={4} y={y + 11}>{t(`rs485.${who}`)}</text>
      <line className={styles.cell} x1={LEFT} x2={width - 12} y1={y + 14} y2={y + 14} />
      {span ? <rect className={styles.drive} data-who={who} x={x(span[0])} y={y} width={(span[1] - span[0]) * PX} height={14} rx={2} /> : null}
    </>
  );
  const chars = (list: readonly Rs485Char[]) =>
    list.map((c) => (
      <g key={c.from} className={c.ok ? undefined : styles.wrong}>
        <line className={styles.cell} x1={x(c.from)} x2={x(c.from)} y1={60} y2={122} />
        <text x={x(c.from + RS485_CHAR_BITS / 2)} y={136} textAnchor="middle">{c.ok ? hex(c.sent) : `✕ ${hex(c.sent)}`}</text>
      </g>
    ));
  return (
    <svg className={styles.wave} style={{ inlineSize: width }} viewBox={`0 0 ${width} 144`} aria-hidden="true">
      {drive("master", 6, result.masterDrives)}
      {drive("slave", 32, result.slaveDrives)}
      <text x={4} y={96}>A − B</text>
      {chars(result.request)}
      {chars(result.answer)}
      {result.spans.map((s) =>
        s.line === "fight" ? (
          <rect key={s.from} className={styles.fight} x={x(s.from)} y={70} width={(s.to - s.from) * PX} height={44} />
        ) : (
          <line key={s.from} className={s.line === "floating" ? styles.floating : styles.line} x1={x(s.from)} x2={x(s.to)} y1={{ one: 72, zero: 112, floating: 92 }[s.line]} y2={{ one: 72, zero: 112, floating: 92 }[s.line]} />
        ),
      )}
    </svg>
  );
}

/** Línea T, T3.9 (BUS-01): a half-duplex RS-485 pair, a teaching model and not an emulation. */
export function Rs485Lab() {
  const { t, i18n } = useTranslation("labs-shared");
  const [setup, setSetup] = useState<Rs485Setup>({ baud: 9600, release: "write", delayUs: DELAY_US, bias: true, swapped: false });
  const result = useMemo(() => rs485(setup), [setup]);
  usePublishFacts(rs485Facts(setup, result));
  const set = (over: Partial<Rs485Setup>) => setSetup((s) => ({ ...s, ...over }));
  const n = (v: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: 0 });
  const good = (list: readonly Rs485Char[]) => list.filter((c) => c.ok).length;
  return (
    <div className={styles.lab}>
      <p className={styles.badge}>{t("notEmulated")}</p>
      <p className={styles.note}>{t("rs485.intro")}</p>
      <div className={styles.field}>
        <span>{t("rs485.release")}</span>
        <ChoiceGroup label={t("rs485.release")} value={setup.release} onChange={(release) => set({ release })} choices={RELEASES.map((key) => ({ key, label: t(`rs485.releases.${key}`) }))} />
      </div>
      <div className={styles.field}>
        <span>{t("rs485.baud")}</span>
        <ChoiceGroup label={t("rs485.baud")} value={setup.baud} onChange={(baud) => set({ baud })} choices={BAUDS.map((key) => ({ key, label: String(key) }))} />
      </div>
      <Switch label={t("rs485.bias")} hint={t("rs485.biasHint")} checked={setup.bias} onChange={(bias) => set({ bias })} />
      <Switch label={t("rs485.swapped")} checked={setup.swapped} onChange={(swapped) => set({ swapped })} />
      <ScrollBox label={t("rs485.drawing")}>
        <Pair result={result} />
      </ScrollBox>
      <p className={styles.verdict} data-ok={result.outcome === "ok"} role="status">
        {t(`rs485.outcomes.${result.outcome}`)}
      </p>
      <ul className={styles.counts}>
        <li>{t("rs485.request", { good: good(result.request), all: result.request.length })}</li>
        <li>{result.slaveDrives ? t("rs485.answer", { good: good(result.answer), all: result.answer.length }) : t("rs485.noAnswer")}</li>
        <li>{t("rs485.fight", { us: n(result.fightUs) })}</li>
        <li>{t("rs485.silence", { us: n(result.silenceUs) })}</li>
      </ul>
      <p className={styles.note}>{t("rs485.legend")}</p>
    </div>
  );
}
