import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Icon } from "@/ui/Icon";
import { courseIndexQuery, courseTitlesQuery, hasSpanish, unitHref } from "./data";
import { titlesFrom } from "./theory-language";
import { type TheoryLink, theoryOfLesson } from "./theory-map";
import styles from "./LessonTheory.module.css";

/** Near the start of a lesson: the handbook sections it puts into practice (packs/courses/map.json). */
export function LessonTheory({ lessonId }: { lessonId: string }) {
  const { t } = useTranslation();
  const links = theoryOfLesson(lessonId);
  if (links.length === 0) return null;
  return (
    <section className={styles.card} aria-labelledby={`theory-${lessonId}`}>
      <h3 id={`theory-${lessonId}`}>
        <Icon name="book" size={18} /> {t("lessonTheory.title")}
      </h3>
      <TheoryList links={links} />
    </section>
  );
}

/** Theory sections as links, titled from their course's contents (a small, cached chunk). */
export function TheoryList({ links }: { links: readonly TheoryLink[] }) {
  const { i18n } = useTranslation();
  const courses = [...new Set(links.map((l) => l.course))];
  const indexes = useQueries({ queries: courses.map(courseIndexQuery) });
  const translated = useQueries({
    queries: courses.map((c) => courseTitlesQuery(c, i18n.resolvedLanguage === "es" && hasSpanish(c))),
  });
  const titleOf = (link: TheoryLink) => {
    const at = courses.indexOf(link.course);
    const unit = indexes[at]?.data?.groups.flatMap((g) => g.units).find((u) => u.id === link.unit);
    const titles = titlesFrom(translated[at]?.data ?? null, "en");
    return { lang: titles.lang, text: unit ? `${unit.n ? `${unit.n} ` : ""}${titles.unit(unit)}` : link.unit };
  };
  return (
    <ul className={styles.list}>
      {links.map((link) => {
        const title = titleOf(link);
        return (
          <li key={`${link.course}/${link.unit}`}>
            <Link to={unitHref(link.course, link.unit)} lang={title.lang}>
              {title.text}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
