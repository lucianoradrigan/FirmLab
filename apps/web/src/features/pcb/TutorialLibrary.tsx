import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { TUTORIAL_GROUPS } from "@/content/pcb-tutorials";
import { filterLibrary, type LibraryFilter, progressOf, type TutorialLevel } from "@/domain/pcb/tutorial-library";
import { PCB_COURSE, tallyTicks, tutorialsOf } from "@/domain/pcb/tutorials";
import { courseIndexQuery } from "@/features/theory/data";
import { Icon } from "@/ui/Icon";
import { dynamicT } from "./i18n";
import { tutorialCard, tutorialUnitQueries } from "./tutorial-data";
import { usePcbTicks } from "./ticks-store";
import styles from "./tutorial.module.css";

const LEVELS: readonly TutorialLevel[] = ["basic", "intermediate", "advanced"];
const PROGRESS = ["new", "started", "done"] as const;
const ALL: LibraryFilter = { query: "", group: "all", level: "all", progress: "all" };

/**
 * The guided KiCad tutorials as a library: cards grouped by topic, with search, filters, level,
 * time, what to do first and the reader's progress. Each card opens the tutorial's stepper.
 */
export function TutorialLibrary() {
  const { t } = useTranslation("pcb");
  const dt = dynamicT(t);
  const id = useId();
  const { data: index } = useSuspenseQuery(courseIndexQuery(PCB_COURSE));
  const units = useSuspenseQueries({ queries: tutorialUnitQueries(index) });
  const ticks = usePcbTicks();
  const [filter, setFilter] = useState<LibraryFilter>(ALL);
  const all = tutorialsOf(index).flatMap((entry, i) => {
    const unit = units[i]?.data;
    return unit ? [tutorialCard(entry, unit)] : [];
  });
  const items = all.map((c) => {
    const { done, total } = tallyTicks(c.keys, ticks);
    return { ...c, id: c.unit.id, title: c.short, done, total, progress: progressOf(done, total) };
  });
  const shown = filterLibrary(items, filter);
  const titleOf = (unitId: string) => items.find((x) => x.id === unitId)?.short ?? unitId;
  const set = (patch: Partial<LibraryFilter>) => setFilter((f) => ({ ...f, ...patch }));

  return (
    <section aria-labelledby={`${id}-title`} className={styles.library}>
      <div className={styles.libraryHead}>
        <h3 id={`${id}-title`}>{t("library.title")}</h3>
        <p className={styles.muted}>{t("library.intro", { count: items.length })}</p>
      </div>

      <form className={styles.filters} role="search" onSubmit={(e) => e.preventDefault()}>
        <label className={styles.searchField}>
          <span className={styles.label}>{t("library.search")}</span>
          <span className={styles.searchBox}>
            <Icon name="search" size={16} />
            <input type="search" value={filter.query} onChange={(e) => set({ query: e.target.value })} placeholder={t("library.searchHint")} />
          </span>
        </label>
        <label>
          <span className={styles.label}>{t("library.group")}</span>
          <select value={filter.group} onChange={(e) => set({ group: e.target.value })}>
            <option value="all">{t("library.all")}</option>
            {TUTORIAL_GROUPS.map((g) => (
              <option key={g} value={g}>
                {dt(`library.groups.${g}.title`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={styles.label}>{t("library.level")}</span>
          <select value={filter.level} onChange={(e) => set({ level: LEVELS.find((l) => l === e.target.value) ?? "all" })}>
            <option value="all">{t("library.all")}</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {dt(`level.${l}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={styles.label}>{t("library.progress")}</span>
          <select value={filter.progress} onChange={(e) => set({ progress: PROGRESS.find((p) => p === e.target.value) ?? "all" })}>
            <option value="all">{t("library.all")}</option>
            {PROGRESS.map((p) => (
              <option key={p} value={p}>
                {dt(`library.state.${p}`)}
              </option>
            ))}
          </select>
        </label>
      </form>

      <p className={styles.count} role="status">
        {t("library.shown", { count: shown.length, total: items.length })}
        {shown.length < items.length ? (
          <>
            {" · "}
            <button type="button" className={styles.linkButton} onClick={() => setFilter(ALL)}>
              {t("library.clear")}
            </button>
          </>
        ) : null}
      </p>

      {TUTORIAL_GROUPS.map((g) => {
        const inGroup = shown.filter((c) => c.group === g);
        if (!inGroup.length) return null;
        return (
          <section key={g} aria-labelledby={`${id}-${g}`} className={styles.group}>
            <h4 id={`${id}-${g}`}>{dt(`library.groups.${g}.title`)}</h4>
            <p className={styles.muted}>{dt(`library.groups.${g}.text`)}</p>
            <ul className={styles.cards}>
              {inGroup.map((c) => (
                <li key={c.id} className={styles.cardItem} data-progress={c.progress}>
                  <Link to={`/pcb/tutorials/${c.id}`} className={styles.cardLink}>
                    <span className={styles.cardTop}>
                      {c.n ? <span className={styles.mono}>{c.n}</span> : null}
                      {c.kind !== "tutorial" ? <span className={styles.tag}>{t(`kind.${c.kind}`)}</span> : null}
                      {c.video ? (
                        <span className={styles.tag}>
                          <Icon name="steps" size={12} /> {t("library.video")}
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.cardTitle} lang="en">
                      {c.short}
                    </span>
                  </Link>
                  <dl className={styles.facts}>
                    {c.level ? (
                      <div>
                        <dt>{t("library.level")}</dt>
                        <dd>{dt(`level.${c.level}`)}</dd>
                      </div>
                    ) : null}
                    <div>
                      <dt>{t("library.time")}</dt>
                      <dd>{t("library.minutes", { count: c.minutes })}</dd>
                    </div>
                    <div>
                      <dt>{t("library.steps")}</dt>
                      <dd>{c.total}</dd>
                    </div>
                  </dl>
                  {c.after.length ? (
                    <p className={styles.after}>
                      {t("library.after")}{" "}
                      {c.after.map((a, i) => (
                        <span key={a}>
                          {i ? ", " : ""}
                          <Link to={`/pcb/tutorials/${a}`} lang="en">
                            {titleOf(a)}
                          </Link>
                        </span>
                      ))}
                    </p>
                  ) : (
                    <p className={styles.after}>{t("library.noPrereq")}</p>
                  )}
                  <div className={styles.cardProgress}>
                    <span className={styles.bar} aria-hidden="true">
                      <span style={{ inlineSize: `${c.total ? (c.done / c.total) * 100 : 0}%` }} />
                    </span>
                    <span>{dt(`library.state.${c.progress}`)} · {t("tutorial.progress", { done: c.done, total: c.total })}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {shown.length === 0 ? <p className={styles.muted}>{t("library.none")}</p> : null}
    </section>
  );
}
