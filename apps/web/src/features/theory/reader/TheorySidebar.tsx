import { useSuspenseQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Icon } from "@/ui/Icon";
import { COURSE_IDS, courseIndexQuery } from "../data";
import { PracticeCard } from "../PracticeCard";
import { useTitles } from "../theory-language";
import { useTheoryProgress } from "./theory-progress";
import { readerHref, type View } from "./reader-href";
import styles from "./reader.module.css";
import { texTitle } from "@/domain/tex-title";

const fold = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

interface SidebarProps {
  readonly course: string;
  /** The unit being read (from the route, or the page in view in Book view). */
  readonly current: string | null;
  readonly view: View;
  readonly onNavigate?: () => void;
}

/**
 * The reader's left column: which book, its chapters (collapsible, with ticks for what was read and
 * the current one marked), a search over section titles, and the labs for the current chapter.
 */
export function TheorySidebar({ course, current, view, onNavigate }: SidebarProps) {
  const { t } = useTranslation("theory");
  const id = useId();
  const { data: index } = useSuspenseQuery(courseIndexQuery(course));
  const titles = useTitles(course, index.language);
  const read = useTheoryProgress();
  const [query, setQuery] = useState("");
  const q = fold(query.trim());
  const hits = q
    ? // A translated handbook is found by either title: the Spanish shown or the English of the book.
      index.groups.flatMap((g) => g.units.filter((u) => fold(`${u.n ?? ""} ${titles.unit(u)} ${texTitle(u.title)}`).includes(q)).map((u) => ({ g, u })))
    : [];
  const done = (unit: string) => read.has(`${course}/${unit}`);

  return (
    <div className={styles.sidebar}>
      <nav className={styles.books} aria-label={t("reader.books")}>
        {COURSE_IDS.map((c) => (
          <Link key={c} to={readerHref(c, null, view)} aria-current={c === course ? "page" : undefined} onClick={onNavigate}>
            {t(`reader.book.${c === "pcb-v12" ? "pcb" : "firmware"}`)}
          </Link>
        ))}
      </nav>
      <div className={styles.search} role="search">
        <label htmlFor={`${id}-q`} className={styles.visuallyHidden}>
          {t("reader.search")}
        </label>
        <Icon name="search" size={15} />
        <input id={`${id}-q`} type="search" value={query} placeholder={t("reader.search")} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {q ? (
        <div className={styles.results}>
          <p className={styles.small} role="status">
            {t("reader.results", { count: hits.length })}
          </p>
          <ol lang={titles.lang}>
            {hits.slice(0, 40).map(({ u }) => (
              <li key={u.id}>
                <Link to={readerHref(course, u.id, view)} onClick={onNavigate}>
                  {u.n ? <span className={styles.number}>{u.n}</span> : null}
                  {titles.unit(u)}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <nav className={styles.tree} aria-label={t("reader.chapters")}>
          {index.groups.map((g) => {
            const count = g.units.filter((u) => done(u.id)).length;
            const here = g.units.some((u) => u.id === current);
            return (
              <details key={`${g.id}-${here ? "open" : "closed"}`} open={here}>
                <summary>
                  <span lang={titles.lang}>
                    {g.n ? <span className={styles.number}>{g.n}</span> : null}
                    {titles.group(g)}
                  </span>
                  <span className={styles.count} aria-label={t("reader.progress", { done: count, count: g.units.length })}>
                    {count}/{g.units.length}
                  </span>
                </summary>
                <ol lang={titles.lang}>
                  {g.units.map((u) => (
                    <li key={u.id}>
                      <Link
                        to={readerHref(course, u.id, view)}
                        aria-current={u.id === current ? "true" : undefined}
                        onClick={onNavigate}
                      >
                        <span className={styles.tick} aria-hidden="true">
                          {done(u.id) ? <Icon name="check" size={12} /> : null}
                        </span>
                        {u.n ? <span className={styles.number}>{u.n}</span> : null}
                        <span>{titles.unit(u)}</span>
                        {done(u.id) ? <span className={styles.visuallyHidden}>{t("reader.read")}</span> : null}
                      </Link>
                    </li>
                  ))}
                </ol>
              </details>
            );
          })}
        </nav>
      )}
      {current ? (
        <div className={styles.labs}>
          <PracticeCard course={course} unit={current} />
        </div>
      ) : null}
    </div>
  );
}
