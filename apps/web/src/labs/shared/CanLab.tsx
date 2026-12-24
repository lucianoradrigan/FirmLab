import { can, type CanAttempt, type CanFault, type CanField, type CanSetup } from "@firmlab/sim-core/serial";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { canFacts } from "@/domain/facts";
import { usePublishFacts } from "@/features/assistant/screen-context";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { ScrollBox } from "@/ui/ScrollBox";
import styles from "./bus.module.css";

const NAMES = ["sensor", "brake", "panel"] as const;
const IDS = [0x050, 0x080, 0x100, 0x120, 0x200, 0x300] as const;
const FAULTS: readonly CanFault[] = ["none", "hit", "alone", "broken"];
const BITRATE = 500_000;
const START: CanSetup = { nodes: [{ id: 0x120, data: [0x01, 0x2c] }, { id: 0x080, data: [0x00, 0x01] }, { id: 0x300, data: [0x55, 0xaa] }], bitrate: BITRATE, fault: "none" };
const hex = (id: number) => `0x${id.toString(16).toUpperCase().padStart(3, "0")}`;
const LEFT = 78;
const PX = 11;
const ROW = 34;

/** What each contender sends and what the bus carries, bit by bit. */
function Frame({ attempt }: { readonly attempt: CanAttempt }) {
  const { t } = useTranslation("labs-shared");
  const rows = attempt.contenders.length;
  const width = LEFT + attempt.bus.length * PX + 12;
  const height = 22 + (rows + 1) * ROW + 6;
  const path = (levels: readonly number[], top: number) => levels.map((l, i) => `${i === 0 ? "M" : "L"} ${LEFT + i * PX} ${top + (l ? 4 : 24)} H ${LEFT + (i + 1) * PX}`).join(" ");
  const fields: { field: CanField; from: number }[] = [];
  attempt.bus.forEach((b, i) => {
    if (fields.at(-1)?.field !== b.field) fields.push({ field: b.field, from: i });
  });
  return (
    <svg className={styles.wave} style={{ inlineSize: width }} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {fields.map((f) => (
        <g key={f.field}>
          <line className={styles.cell} x1={LEFT + f.from * PX} x2={LEFT + f.from * PX} y1={4} y2={height} />
          <text x={LEFT + f.from * PX + 3} y={14}>{t(`can.fields.${f.field}`)}</text>
        </g>
      ))}
      {attempt.contenders.map((node, r) => {
        const sent = attempt.sent[node] ?? [];
        const lost = attempt.lost.find((l) => l.node === node);
        return (
          <g key={node}>
            <text x={4} y={22 + r * ROW + 18}>{t(`can.nodes.${NAMES[node] ?? "panel"}`)}</text>
            <path className={styles.own} d={path(sent, 22 + r * ROW)} />
            {lost ? <text className={styles.wrong} x={LEFT + sent.length * PX + 4} y={22 + r * ROW + 18}>✕ {t("can.gaveUp")}</text> : null}
          </g>
        );
      })}
      <text x={4} y={22 + rows * ROW + 18}>{t("can.bus")}</text>
      {attempt.bus.map((b, i) => (b.stuff ? <rect key={i} className={styles.stuff} x={LEFT + i * PX} y={22 + rows * ROW} width={PX} height={28} /> : null))}
      <path className={styles.line} d={path(attempt.bus.map((b) => b.level), 22 + rows * ROW)} />
    </svg>
  );
}

/** Línea T, T3.9 (BUS-02): three nodes on a CAN bus, a teaching model and not an emulation. */
export function CanLab() {
  const { t, i18n } = useTranslation("labs-shared");
  const [setup, setSetup] = useState(START);
  const [chosen, setChosen] = useState(0);
  const result = useMemo(() => can(setup), [setup]);
  usePublishFacts(canFacts(setup, result));
  const change = (over: Partial<CanSetup>) => {
    setSetup((s) => ({ ...s, ...over }));
    setChosen(0);
  };
  const name = (i: number) => t(`can.nodes.${NAMES[i] ?? "panel"}`);
  const names = (list: readonly number[]) => list.map(name).join(", ");
  const attempt = result.attempts[chosen];
  const us = (bits: number) => (bits * result.bitUs).toLocaleString(i18n.language, { maximumFractionDigits: 0 });
  return (
    <div className={styles.lab}>
      <p className={styles.badge}>{t("notEmulated")}</p>
      <p className={styles.note}>{t("can.intro")}</p>
      <div className={styles.ids}>
        {setup.nodes.map((node, i) => (
          <label key={NAMES[i]} className={styles.field}>
            <span>{t("can.idOf", { node: name(i) })}</span>
            <select value={node.id} onChange={(e) => change({ nodes: setup.nodes.map((n, k) => (k === i ? { ...n, id: Number(e.target.value) } : n)) })}>
              {IDS.map((id) => (
                <option key={id} value={id}>{hex(id)}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className={styles.field}>
        <span>{t("can.fault")}</span>
        <ChoiceGroup label={t("can.fault")} value={setup.fault} onChange={(fault) => change({ fault })} choices={FAULTS.map((key) => ({ key, label: t(`can.faults.${key}`) }))} />
      </div>
      <p className={styles.verdict} data-ok={result.delivered.length === setup.nodes.length} role="status">
        {result.delivered.length > 0 ? t("can.order", { nodes: names(result.delivered) }) : t("can.nobody")} {t(`can.verdicts.${setup.fault}`)}
      </p>
      {attempt ? (
        <>
          <ScrollBox label={t("can.drawing", { n: chosen + 1 })}>
            <Frame attempt={attempt} />
          </ScrollBox>
          <p className={styles.note}>{t("can.legend")}</p>
        </>
      ) : null}
      <div className={styles.tall}>
      <ScrollBox label={t("can.table")}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t("can.try")}</th>
              <th scope="col">{t("can.time")}</th>
              <th scope="col">{t("can.winner")}</th>
              <th scope="col">{t("can.result")}</th>
              {setup.nodes.map((_, i) => (
                <th key={NAMES[i]} scope="col">{name(i)}: TEC / REC</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.attempts.map((a, i) => (
              <tr key={a.at}>
                <td>
                  <button type="button" className={styles.pick} aria-pressed={i === chosen} aria-label={t("can.see", { n: i + 1 })} onClick={() => setChosen(i)}>
                    {i + 1}
                  </button>
                </td>
                <td>{us(a.at)}</td>
                <td>{names(a.winners)}</td>
                <td>{t(`can.outcomes.${a.outcome}`)}</td>
                {a.counters.map((c, k) => (
                  <td key={NAMES[k]}>
                    {c.tec} / {c.rec}
                    {c.state === "active" ? "" : ` · ${t(`can.states.${c.state}`)}`}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
      </div>
    </div>
  );
}
