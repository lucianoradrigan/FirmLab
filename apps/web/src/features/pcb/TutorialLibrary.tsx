import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { TUTORIAL_GROUPS, type TutorialGroup } from "@/content/pcb-tutorials";
import { filterFromParams, NO_FILTER, paramsOf } from "@/domain/pcb/library-view";
import { filterLibrary, type LibraryFilter, type TutorialLevel } from "@/domain/pcb/tutorial-library";
import { Icon, type IconName } from "@/ui/Icon";
import { dynamicT } from "./i18n";
import { TOPIC_ICON, topicStyle } from "./topics";
import { type TutorialItem, useTutorialItems } from "./use-tutorials";
import styles from "./tutorial.module.css";

const LEVELS: readonly TutorialLevel[] = ["basic", "intermediate", "advanced"];
const PROGRESS = ["new", "started", "done"] as const;
const KIND_ICON: Readonly<Record<TutorialItem["kind"], IconName>> = {
  tutorial: "steps",
  laboratory: "flask",
  challenge: "flag",
};

/**
 * The guided KiCad tutorials as a library (#/pcb/tutorials, Etapa 15.2): search, topic chips in
 * each topic's colour, level and progress, all kept in the URL; the cards grouped by topic under a
 * coloured heading. Each card opens the tutorial's stepper.
 */
export function TutorialLibrary() {
  const { t } = useTranslation("pcb");
  const dt = dynamicT(t);
  const id = useId();
  const items = useTutorialItems();
  const [params, setParams] = useSearchParams();
  const inUrl = filterFromParams(params, TUTORIAL_GROUPS);
  // The search box keeps its own text, read from the URL when the page opens and written back to it
  // (a shared link keeps the search), so fast typing never waits for the router.
  const [query, setQuery] = useState(inUrl.query);
  const filter: LibraryFilter = { ...inUrl, query };
  const shown = filterLibrary(items, filter);
  const titleOf = (unitId: string) => items.find((x) => x.id === unitId)?.short ?? unitId;
  // A topic or a select is a step the reader may want Back for; each key typed in the search is not.
  const set = (patch: Partial<LibraryFilter>, replace = false) => {
    const next = { ...filter, ...patch };
    setQuery(next.query);
    setParams(paramsOf(next), { replace, preventScrollReset: true });
  };
  const groups = filter.group === "all" ? TUTORIAL_GROUPS : TUTORIAL_GROUPS.filter((g) => g === filter.group);

  return (
    <section aria-labelledby={`${id}-title`} className={styles.library}>
      <div className={styles.libraryHead}>
        <h2 id={`${id}-title`}>{t("library.title")}</h2>
        <p className={styles.muted}>{t("library.intro", { count: items.length })}</p>
      </div>

      <form className={styles.filters} role="search" onSubmit={(e) => e.preventDefault()}>
        <label className={styles.searchField}>
          <span className={styles.label}>{t("library.search")}</span>
          <span className={styles.searchBox}>
            <Icon name="search" size={16} />
            <input
              type="search"
              value={filter.query}
              onChange={(e) => set({ query: e.target.value }, true)}
              placeholder={t("library.searchHint")}
            />
          </span>
        </label>
        <fieldset className={styles.topicChips}>
          <legend className={styles.label}>{t("library.group")}</legend>
          <button
            type="button"
            className={styles.chip}
            aria-pressed={filter.group === "all"}
            onClick={() => set({ group: "all" })}
          >
            {t("library.all")}
          </button>
          {TUTORIAL_GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              className={styles.chip}
              style={topicStyle(g)}
              aria-pressed={filter.group === g}
              onClick={() => set({ group: filter.group === g ? "all" : g })}
            >
              <Icon name={TOPIC_ICON[g]} size={15} />
              {dt(`library.groups.${g}.title`)}
            </button>
          ))}
        </fieldset>
        <div className={styles.selects}>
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
            <select
              value={filter.progress}
              onChange={(e) => set({ progress: PROGRESS.find((p) => p === e.target.value) ?? "all" })}
            >
              <option value="all">{t("library.all")}</option>
              {PROGRESS.map((p) => (
                <option key={p} value={p}>
                  {dt(`library.state.${p}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </form>

      <p className={styles.count} role="status">
        {t("library.shown", { count: shown.length, total: items.length })}
        {shown.length < items.length ? (
          <>
            {" · "}
            <button type="button" className={styles.linkButton} onClick={() => set(NO_FILTER)}>
              {t("library.clear")}
            </button>
          </>
        ) : null}
      </p>

      {groups.map((g) => {
        const inGroup = shown.filter((c) => c.group === g);
        if (!inGroup.length) return null;
        return (
          <section key={g} aria-labelledby={`${id}-${g}`} className={styles.group} style={topicStyle(g)}>
            <header className={styles.groupHead}>
              <span className={styles.groupIcon} aria-hidden="true">
                <Icon name={TOPIC_ICON[g]} size={22} />
              </span>
              <div>
                <h3 id={`${id}-${g}`}>{dt(`library.groups.${g}.title`)}</h3>
                <p className={styles.muted}>{dt(`library.groups.${g}.text`)}</p>
              </div>
            </header>
            <ul className={styles.cards}>
              {inGroup.map((c) => (
                <TutorialCardItem key={c.id} card={c} titleOf={titleOf} />
              ))}
            </ul>
          </section>
        );
      })}
      {shown.length === 0 ? <p className={styles.muted}>{t("library.none")}</p> : null}
    </section>
  );
}

function TutorialCardItem({ card: c, titleOf }: { card: TutorialItem; titleOf: (id: string) => string }) {
  const { t } = useTranslation("pcb");
  const dt = dynamicT(t);
  const group: TutorialGroup = c.group;
  return (
    <li className={styles.cardItem} data-progress={c.progress} style={topicStyle(group)}>
      <Link to={`/pcb/tutorials/${c.id}`} className={styles.cardLink}>
        <span className={styles.cardTop}>
          <span className={styles.kindTag}>
            <Icon name={KIND_ICON[c.kind]} size={14} /> {t(`kind.${c.kind}`)}
          </span>
          {c.n ? <span className={styles.mono}>{c.n}</span> : null}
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
            <dd className={styles.levelScale} data-level={c.level}>
              <span aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {dt(`level.${c.level}`)}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>{t("library.time")}</dt>
          <dd>
            <Icon name="time" size={13} /> {t("library.minutes", { count: c.minutes })}
          </dd>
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
        <span>
          {dt(`library.state.${c.progress}`)} · {t("tutorial.progress", { done: c.done, total: c.total })}
        </span>
      </div>
    </li>
  );
}
