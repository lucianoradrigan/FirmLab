import { useSuspenseQueries } from "@tanstack/react-query";
import { Fragment, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { chipContentQuery } from "@/content/queries";
import type { Board } from "@/domain/board";
import { useNumber } from "@/features/chip/hooks/use-format";
import { currentIn } from "@/features/chip/logic/sensor-sheets";
import { useLocale } from "@/i18n/use-locale";
import { useBoardList } from "@/platform/board-store";
import { CHIPS } from "@/platform/chip-registry";
import { onboardSensors } from "@/platform/onboard-sensors";
import { Icon } from "@/ui/Icon";
import page from "@/features/chip/pages/page.module.css";
import { BoardThumb } from "../BoardThumb";
import { type ChipFacts, COMPARE_MAX, compareRows, differences, parseIds, ROW_GROUPS, type Value } from "./board-compare";
import styles from "./ComparePage.module.css";

type Plain = (key: string, options?: Readonly<Record<string, unknown>>) => string;

/**
 * #/boards/compare?ids=a,b: the boards picked in the gallery, side by side. First what changes
 * between them, grouped by value; then every fact in a table, the rows that differ marked, with a
 * switch to hide the rows they share.
 */
export function ComparePage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const list = useBoardList();
  const ids = parseIds(params.get("ids"), (id) => list.some((b) => b.id === id), COMPARE_MAX);
  const boards = ids.flatMap((id) => list.filter((b) => b.id === id));
  const remove = (id: string) =>
    setParams((p) => {
      p.set("ids", ids.filter((x) => x !== id).join(","));
      return p;
    });
  return (
    <div className={page.page}>
      <header className={page.hero}>
        <p className={page.kicker}>{t("compare.kicker")}</p>
        <h1 className={page.title}>{t("compare.title")}</h1>
        <p className={page.lead}>{t("compare.lead")}</p>
      </header>
      {boards.length < 2 ? (
        <p>
          {t("compare.needTwo")} <Link to="/boards">{t("compare.pick")}</Link>
        </p>
      ) : (
        <Suspense fallback={<p className={page.note}>{t("compare.loading")}</p>}>
          <Comparison boards={boards} onRemove={remove} />
        </Suspense>
      )}
    </div>
  );
}

function Comparison({ boards, onRemove }: { boards: readonly Board[]; onRemove: (id: string) => void }) {
  const { t } = useTranslation();
  const plain = t as unknown as Plain;
  const num = useNumber();
  const locale = useLocale();
  const mcus = [...new Set(boards.map((b) => b.mcu))].filter((m) => CHIPS.has(m));
  const chips = useSuspenseQueries({ queries: mcus.map((m) => chipContentQuery(locale, m)) }).map((q) => q.data);
  const chipOf = (mcu: string): ChipFacts | undefined => {
    const c = chips[mcus.indexOf(mcu)];
    return c ? { name: c.about.name, headline: c.headline, power: c.power } : undefined;
  };
  const rows = compareRows(boards.map((board) => ({ board, chip: chipOf(board.mcu), sensors: onboardSensors(board.id).map((s) => s.name) })));
  const diff = differences(rows);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const shown = onlyDiff ? rows.filter((r) => r.differs) : rows;
  const same = rows.length - rows.filter((r) => r.differs).length;

  const text = (v: Value): string => {
    switch (v.kind) {
      case "none":
        return "—";
      case "text":
        return v.text;
      case "word":
        return plain(`compare.values.${v.key}`);
      case "num":
        return v.unit ? `${num(v.n)} ${v.unit}` : num(v.n);
      case "size":
        return `${num(v.w, 1)} × ${num(v.h, 1)} mm`;
      case "list":
        return v.items.join(", ");
      case "mode": {
        const c = currentIn(v.ma);
        return `${num(c.value)} ${c.unit} · ${v.name}`;
      }
    }
  };
  const cell = (v: Value, key: string) =>
    v.kind === "list" ? (
      <ul className={styles.list}>
        {v.items.map((item) => (
          <li key={item}>{key === "toolchains" ? plain(`compare.toolchains.${item}`, { defaultValue: item }) : item}</li>
        ))}
      </ul>
    ) : (
      text(v)
    );
  const names = (idx: readonly number[]) => idx.map((i) => boards[i]?.display.short ?? "").join(", ");

  return (
    <>
      <section className={page.tight} aria-labelledby="compare-summary">
        <h2 id="compare-summary" className={page.h2}>
          {t("compare.summaryTitle")}
        </h2>
        {diff.length ? (
          <ul className={styles.summary}>
            {diff.map((d) => (
              <li key={d.key}>
                <strong>{plain(`compare.rows.${d.key}`)}</strong>
                <ul>
                  {d.groups.map((g) => (
                    <li key={g.boards.join("-")}>
                      <span className={styles.value}>{d.key === "toolchains" && g.value.kind === "list" ? g.value.items.map((i) => plain(`compare.toolchains.${i}`, { defaultValue: i })).join(", ") : text(g.value)}</span>
                      <span className={styles.who}> — {names(g.boards)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("compare.allSame")}</p>
        )}
        <p className={page.note}>{t("compare.shared", { count: same })}</p>
      </section>

      <section className={page.tight} aria-labelledby="compare-table">
        <div className={styles.tableHead}>
          <h2 id="compare-table" className={page.h2}>
            {t("compare.tableTitle")}
          </h2>
          <label className={styles.toggle}>
            <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
            {t("compare.onlyDiff")}
          </label>
        </div>
        <div className={styles.scroll} role="region" aria-labelledby="compare-table">
          <table className={styles.table}>
            <thead>
              <tr>
                <td />
                {boards.map((b) => (
                  <th key={b.id} scope="col">
                    <div className={styles.board}>
                      <BoardThumb board={b} />
                      <Link to={`/boards/${b.id}`}>{b.display.short}</Link>
                      {boards.length > 2 ? (
                        <button type="button" className={styles.remove} onClick={() => onRemove(b.id)} aria-label={t("compare.remove", { board: b.display.short })}>
                          <Icon name="close" size={14} />
                        </button>
                      ) : null}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROW_GROUPS.map((group) => {
                const inGroup = shown.filter((r) => r.group === group);
                if (!inGroup.length) return null;
                return (
                  <Fragment key={group}>
                    <tr className={styles.group}>
                      <th scope="colgroup" colSpan={boards.length + 1}>
                        {plain(`compare.groups.${group}`)}
                      </th>
                    </tr>
                    {inGroup.map((r) => (
                      <tr key={r.key} data-differs={r.differs || undefined}>
                        <th scope="row">
                          {plain(`compare.rows.${r.key}`)}
                          {r.differs ? <span className={styles.mark}> · {t("compare.differs")}</span> : null}
                        </th>
                        {r.values.map((v, i) => (
                          <td key={boards[i]?.id ?? i}>{cell(v, r.key)}</td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={page.note}>{t("compare.sources")}</p>
      </section>
    </>
  );
}
