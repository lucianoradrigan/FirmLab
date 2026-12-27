import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Icon } from "@/ui/Icon";
import { CourseContext } from "./course-context";
import { courseIndexQuery, locate, minutesOf, spanishUnitQuery, webUnitHref, unitQuery } from "./data";
import { placeId, TheoryBlocks } from "./TheoryBlocks";
import { useOriginal, useSpanishOffered, useTitles } from "./theory-language";
import { TranslationNote } from "./TranslationNote";
import styles from "./theory.module.css";
import { faultOfUnit } from "@/domain/pcb/faults";
import { texTitle } from "@/domain/tex-title";

/** #/theory/:course/:unit: one section of a handbook, with where it sits and how to practise it. */
export function UnitPage({ course, unitId, at }: { course: string; unitId: string; at: string | null }) {
  const { t } = useTranslation("theory");
  const { data: index } = useSuspenseQuery(courseIndexQuery(course));
  const { data: source } = useSuspenseQuery(unitQuery(course, unitId));
  const offered = useSpanishOffered(course);
  const { data: translated } = useSuspenseQuery(spanishUnitQuery(course, unitId, offered));
  const original = useOriginal();
  const titles = useTitles(course, index.language);
  const spanish = translated && !original ? translated : null;
  const unit = spanish?.unit ?? source;
  const place = locate(index, unitId);
  const fault = faultOfUnit(course, unitId);

  // A cross-reference lands on its heading, figure or equation; any other visit starts at the top.
  useEffect(() => {
    const target = at ? document.getElementById(placeId(at)) : null;
    if (target) {
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
    } else window.scrollTo({ top: 0 });
  }, [unitId, at]);

  return (
    <CourseContext value={course}>
      <div className={styles.reader}>
        <article className={styles.article} lang={spanish?.language ?? index.language} aria-labelledby="th-unit-title">
          <header className={styles.header}>
            <p className={styles.kicker} lang={undefined}>
              <Link to={`/theory/${course}`} lang={index.language}>
                {index.title}
              </Link>
              {place ? (
                <span lang={titles.lang}>
                  {" · "}
                  {place.group.n ? `${place.group.n} ` : ""}
                  {titles.group(place.group)}
                </span>
              ) : null}
            </p>
            <h2 id="th-unit-title">
              {unit.n ? <span className={styles.number}>{unit.n}</span> : null}
              {texTitle(unit.title)}
            </h2>
            <p className={styles.meta}>
              {t("minutes", { count: minutesOf(unit.words) })} · <span>{t(spanish ? "translated" : "language")}</span>
            </p>
            {fault ? (
              <p className={styles.meta}>
                <Link to={`/pcb/faults?case=${fault}`}>{t("fault")}</Link>
              </p>
            ) : null}
          </header>
          {translated ? (
            <TranslationNote spanish={spanish !== null} reviewed={translated.reviewed} pending={translated.pending} />
          ) : null}
          <TheoryBlocks blocks={unit.blocks} />
          {unit.notes.length ? (
            <section className={styles.notes} aria-label={t("notes")}>
              <ol>
                {unit.notes.map((note, i) => (
                  <li key={i} id={placeId(`fn-${i + 1}`)}>
                    <TheoryBlocks blocks={note} />
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </article>
        <nav className={styles.pager} aria-label={t("pager")}>
          {place?.previous ? (
            <Link to={webUnitHref(course, place.previous.id)} rel="prev">
              <Icon name="back" size={16} />
              <span>
                <small>{t("previous")}</small>
                <span lang={titles.lang}>{titles.unit(place.previous)}</span>
              </span>
            </Link>
          ) : (
            <span />
          )}
          {place?.next ? (
            <Link to={webUnitHref(course, place.next.id)} rel="next" className={styles.next}>
              <span>
                <small>{t("next")}</small>
                <span lang={titles.lang}>{titles.unit(place.next)}</span>
              </span>
              <Icon name="arrow" size={16} />
            </Link>
          ) : null}
        </nav>
      </div>
    </CourseContext>
  );
}
