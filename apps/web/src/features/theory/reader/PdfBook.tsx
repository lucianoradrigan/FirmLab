import "pdfjs-dist/web/pdf_viewer.css";
import { type FormEvent, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EventBus, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import { Icon } from "@/ui/Icon";
import type { Place } from "./book-files";
import styles from "./reader.module.css";

interface PdfBookProps {
  /** The PDF, served beside the app (theory-pdf/<book>.pdf). */
  readonly url: string;
  /** Where to open: a page and the heading's height on it; changing it scrolls there. */
  readonly place: Place;
  /** Called as the reader scrolls: the page most in view. */
  readonly onPage: (page: number) => void;
  /** Shown when the PDF cannot load: switch to the Web view. */
  readonly onWebView: () => void;
}

type Status = "loading" | "ready" | "error";

/**
 * Book view: the handbook's PDF in PDF.js's own viewer (continuous scroll, text selection, links
 * inside the book), with zoom, page number and search. The worker is a file of this build (no CDN);
 * PDF.js loads only here, so the rest of the guide never pays for it.
 */
export default function PdfBook({ url, place, onPage, onWebView }: PdfBookProps) {
  const [page, top] = place;
  const { t } = useTranslation("theory");
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<PDFViewer | null>(null);
  const bus = useRef<EventBus | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [pages, setPages] = useState(0);
  const [current, setCurrent] = useState(page);
  const [typed, setTyped] = useState(String(page));
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<{ current: number; total: number } | null>(null);
  const reportPage = useEffectEvent((n: number) => {
    setCurrent(n);
    setTyped(String(n));
    onPage(n);
  });
  const show = useEffectEvent((v: PDFViewer) => {
    if (top === null) v.currentPageNumber = page;
    // An /XYZ destination: the heading at the top of the view, at the current zoom.
    else v.scrollPageIntoView({ pageNumber: page, destArray: [null, { name: "XYZ" }, null, top + 12, null] });
  });

  useEffect(() => {
    const box = container.current;
    if (!box) return;
    let cancelled = false;
    let destroy: (() => void) | null = null;
    setStatus("loading");
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        // pdf_viewer.mjs reads the library from this global.
        Object.assign(globalThis, { pdfjsLib: pdfjs });
        const ui = await import("pdfjs-dist/web/pdf_viewer.mjs");
        if (cancelled) return;
        const eventBus = new ui.EventBus();
        const links = new ui.PDFLinkService({ eventBus, externalLinkTarget: ui.LinkTarget.BLANK });
        const findController = new ui.PDFFindController({ eventBus, linkService: links });
        const pdfViewer = new ui.PDFViewer({ container: box, eventBus, linkService: links, findController });
        links.setViewer(pdfViewer);
        eventBus.on("pagesinit", () => {
          pdfViewer.currentScaleValue = "page-width";
          show(pdfViewer);
        });
        eventBus.on("pagechanging", (e: { pageNumber: number }) => reportPage(e.pageNumber));
        eventBus.on("updatefindmatchescount", (e: { matchesCount: { current: number; total: number } }) =>
          setMatches(e.matchesCount),
        );
        eventBus.on("updatefindcontrolstate", (e: { matchesCount?: { current: number; total: number } }) => {
          if (e.matchesCount) setMatches(e.matchesCount);
        });
        // Whole file, no range requests: the service worker can then keep it for offline reading.
        const task = pdfjs.getDocument({ url, disableRange: true, disableStream: true });
        destroy = () => {
          void task.destroy();
          pdfViewer.cleanup();
        };
        const doc = await task.promise;
        if (cancelled) return;
        pdfViewer.setDocument(doc);
        links.setDocument(doc);
        viewer.current = pdfViewer;
        bus.current = eventBus;
        setPages(doc.numPages);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
      destroy?.();
      viewer.current = null;
      bus.current = null;
    };
  }, [url]);

  // A chapter chosen in the sidebar.
  useEffect(() => {
    const v = viewer.current;
    if (v && status === "ready") show(v);
  }, [page, top, status]);

  const goTo = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(typed);
    if (viewer.current && Number.isInteger(n) && n >= 1 && n <= pages) viewer.current.currentPageNumber = n;
    else setTyped(String(current));
  };
  const zoom = (factor: number) => {
    const v = viewer.current;
    if (v) v.currentScale = Math.min(4, Math.max(0.4, v.currentScale * factor));
  };
  const find = (again: boolean, previous = false) => {
    if (!query.trim()) return;
    bus.current?.dispatch("find", {
      source: null,
      type: again ? "again" : "",
      query: query.trim(),
      caseSensitive: false,
      entireWord: false,
      highlightAll: true,
      findPrevious: previous,
      matchDiacritics: false,
    });
  };

  return (
    <section className={styles.book} aria-label={t("reader.bookView")}>
      <div className={styles.toolbar}>
        <form className={styles.pageForm} onSubmit={goTo}>
          <label htmlFor={`${id}-page`}>{t("reader.page")}</label>
          <input
            id={`${id}-page`}
            className={styles.pageInput}
            inputMode="numeric"
            value={typed}
            disabled={status !== "ready"}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={goTo}
          />
          <span>{t("reader.of", { count: pages })}</span>
        </form>
        <div className={styles.zoom} role="group" aria-label={t("reader.zoom")}>
          <button type="button" onClick={() => zoom(1 / 1.2)} aria-label={t("reader.zoomOut")} disabled={status !== "ready"}>
            −
          </button>
          <button
            type="button"
            onClick={() => {
              if (viewer.current) viewer.current.currentScaleValue = "page-width";
            }}
            disabled={status !== "ready"}
          >
            {t("reader.fit")}
          </button>
          <button type="button" onClick={() => zoom(1.2)} aria-label={t("reader.zoomIn")} disabled={status !== "ready"}>
            +
          </button>
        </div>
        <form
          className={styles.find}
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            find(matches !== null);
          }}
        >
          <label htmlFor={`${id}-find`} className={styles.visuallyHidden}>
            {t("reader.findInBook")}
          </label>
          <input
            id={`${id}-find`}
            type="search"
            value={query}
            placeholder={t("reader.findInBook")}
            disabled={status !== "ready"}
            onChange={(e) => {
              setQuery(e.target.value);
              setMatches(null);
            }}
          />
          <button type="button" aria-label={t("reader.findPrevious")} onClick={() => find(true, true)} disabled={!matches?.total}>
            <Icon name="up" size={14} />
          </button>
          <button type="submit" aria-label={t("reader.findNext")} disabled={status !== "ready" || !query.trim()}>
            <Icon name="search" size={14} />
          </button>
          {matches ? (
            <output className={styles.matches} aria-live="polite">
              {matches.total ? t("reader.matches", { current: matches.current, count: matches.total }) : t("reader.noMatches")}
            </output>
          ) : null}
        </form>
      </div>
      <div className={styles.stage}>
        {/* PDF.js needs an absolutely positioned scroll container holding one empty div. Browsers
            make a scroll container keyboard-focusable themselves. */}
        <div ref={container} className={styles.pdfContainer}>
          <div className="pdfViewer" />
        </div>
        {status === "loading" ? <p className={styles.overlay}>{t("reader.loading")}</p> : null}
        {status === "error" ? (
          <div className={styles.overlay} role="alert">
            <p>{t("reader.failed")}</p>
            <button type="button" className={styles.switch} onClick={onWebView}>
              {t("reader.openWeb")}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
