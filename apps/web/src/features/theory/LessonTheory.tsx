import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Icon } from "@/ui/Icon";
import { courseIndexQuery, unitHref } from "./data";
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
  const courses = [...new Set(links.map((l) => l.course))];
  const indexes = useQueries({ queries: courses.map(courseIndexQuery) });
  const titleOf = (link: TheoryLink) => {
    const index = indexes[courses.indexOf(link.course)]?.data;
    const unit = index?.groups.flatMap((g) => g.units).find((u) => u.id === link.unit);
    return unit ? `${unit.n ? `${unit.n} ` : ""}${unit.title}` : link.unit;
  };
  return (
    <ul className={styles.list} lang="en">
      {links.map((link) => (
        <li key={`${link.course}/${link.unit}`}>
          <Link to={unitHref(link.course, link.unit)}>{titleOf(link)}</Link>
        </li>
      ))}
    </ul>
  );
}
