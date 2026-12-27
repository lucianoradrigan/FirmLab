import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { Icon } from "@/ui/Icon";
import { CourseContents } from "../CourseContents";
import { courseIndexQuery } from "../data";
import { useSpanishOffered } from "../theory-language";
import { UnitPage } from "../UnitPage";
import { bookQuery, type Place, unitAtPage } from "./book-files";
import { readerHref, type View, viewOf } from "./reader-href";
import styles from "./reader.module.css";
import { theoryProgress } from "./theory-progress";
import { TheorySidebar } from "./TheorySidebar";

const PdfBook = lazy(() => import("./PdfBook"));

interface TheoryReaderProps {
  readonly course: string;
  readonly unitId: string | null;
  readonly at: string | null;
  /** ?view= as the link wrote it. */
  readonly asked: string | null;
}

/**
 * #/theory/:book/:chapter?: the handbook with its chapters on the left (a drawer on phones) and, on
 * the right, the book as printed (Book view, the PDF) or as a web page (Web view, the converted
 * text the assistant and the cross-references link into).
 */
export function TheoryReader({ course, unitId, at, asked }: TheoryReaderProps) {
  const { t } = useTranslation("theory");
  const navigate = useNavigate();
  const { data: index } = useSuspenseQuery(courseIndexQuery(course));
  const spanish = useSpanishOffered(course);
  const book = useQuery(bookQuery(course));
  const hasBook = Boolean(book.data);
  const view: View = viewOf(asked, at, hasBook || book.isPending);
  const order = index.groups.flatMap((g) => [g.id, ...g.units.map((u) => u.id)]);
  const unitIds = new Set(index.groups.flatMap((g) => g.units.map((u) => u.id)));
  // In Book view the page in view decides the chapter the sidebar marks (until the route changes).
  const [inView, setInView] = useState<{ readonly from: string | null; readonly unit: string | null }>({ from: null, unit: null });
  const current = view === "book" && inView.from === unitId ? (inView.unit ?? unitId) : unitId;
  const drawer = useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (unitId && view === "web") theoryProgress.mark(course, unitId);
  }, [course, unitId, view]);

  useEffect(() => {
    const box = drawer.current;
    if (drawerOpen && box && !box.open) box.showModal();
    else if (!drawerOpen && box?.open) box.close();
  }, [drawerOpen]);

  const target: Place = (unitId ? book.data?.pages[unitId] : undefined) ?? [1, null];
  const onPage = (page: number) => {
    // The chapter asked for stays marked while its first page is in view, even if the next one
    // also starts on that page.
    const at = book.data ? (target[0] === page && unitId ? unitId : unitAtPage(order, book.data.pages, page)) : null;
    const unit = at && unitIds.has(at) ? at : null;
    setInView({ from: unitId, unit });
    if (unit) theoryProgress.mark(course, unit);
  };

  const sidebar = (onNavigate?: () => void) => (
    <TheorySidebar course={course} current={current} view={view} onNavigate={onNavigate} />
  );

  return (
    <div className={styles.layout}>
      <aside className={styles.side} aria-label={t("reader.sidebar")}>
        {sidebar()}
      </aside>
      <dialog
        ref={drawer}
        className={styles.drawer}
        aria-label={t("reader.sidebar")}
        onClose={() => setDrawerOpen(false)}
      >
        <div className={styles.drawerHead}>
          <p className={styles.drawerTitle}>{t("contents")}</p>
          <button type="button" className={styles.iconButton} aria-label={t("reader.closeContents")} onClick={() => setDrawerOpen(false)}>
            <Icon name="close" size={18} />
          </button>
        </div>
        {sidebar(() => setDrawerOpen(false))}
      </dialog>
      <div className={styles.main}>
        <div className={styles.bar}>
          <button type="button" className={styles.contentsButton} onClick={() => setDrawerOpen(true)}>
            <Icon name="steps" size={16} /> {t("contents")}
          </button>
          <p className={styles.bookTitle} lang={index.language}>
            <Link to="/theory">{t("title")}</Link> · {index.title}
          </p>
          {hasBook ? (
            <ChoiceGroup
              label={t("reader.view")}
              choices={[
                { key: "book", label: t("reader.bookView") },
                { key: "web", label: t("reader.webView") },
              ]}
              value={view}
              onChange={(v) => void navigate(readerHref(course, current ?? unitId, v), { replace: true })}
            />
          ) : null}
        </div>
        {!hasBook && !book.isPending ? <p className={styles.note}>{t("reader.noPdf")}</p> : null}
        {spanish && view === "book" ? (
          <p className={styles.note}>
            {t("translation.book")} <Link to={readerHref(course, current ?? unitId, "web")}>{t("translation.openSpanish")}</Link>
          </p>
        ) : null}
        {view === "book" && book.data ? (
          <Suspense fallback={<p className={styles.note}>{t("reader.loading")}</p>}>
            <PdfBook
              url={book.data.url}
              place={target}
              onPage={onPage}
              onWebView={() => void navigate(readerHref(course, current ?? unitId, "web"), { replace: true })}
            />
          </Suspense>
        ) : view === "book" ? (
          <p className={styles.note}>{t("reader.loading")}</p>
        ) : unitId ? (
          <UnitPage course={course} unitId={unitId} at={at} />
        ) : (
          <CourseContents course={course} />
        )}
      </div>
    </div>
  );
}
