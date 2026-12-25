import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { type CatalogEntry } from "@/app/route-catalog";
import { MODES, modesOfEntry, STUDY_PATH } from "@/content/study";
import { kitParts } from "@/domain/kit";
import { lessonKit } from "@/content/kit";
import { useBoardList } from "@/platform/board-store";
import { useTypedAhead } from "@/lib/use-typed-ahead";
import { useBoard } from "@/platform/use-board";
import { pickLang } from "@/features/protocols/pick";
import catalog from "../../../../../packs/routes/catalog.json";
import styles from "./Study.module.css";
import { useStudyLessons } from "./use-study-lessons";

const KINDS = ["lesson", "code", "theory", "tutorial", "calculator", "board", "help", "page"] as const;
const PAGE_SIZE = 24;
const entries: readonly CatalogEntry[] = catalog.routes as CatalogEntry[];

const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/\bi[\s-]+2[\s-]*c\b/g, "i2c");

export function ResourcesPage() {
  const { t, i18n } = useTranslation(["common", "home"]);
  const lang = pickLang(i18n.language);
  const boards = useBoardList();
  const active = useBoard();
  const lessons = useStudyLessons();
  const [params, setParams] = useSearchParams();
  const [typed, note] = useTypedAhead();
  const query = typed.q ?? params.get("q") ?? "";
  const tokens = fold(query).trim().split(/\s+/).filter(Boolean);
  const kind = KINDS.find((item) => item === params.get("kind"));
  const boardFilter = boards.find((board) => board.id === params.get("for"));
  const mode = MODES.find((item) => item === params.get("mode"));
  const matches = entries.flatMap((entry) => {
    if (kind && kind !== entry.kind) return [];
    if (boardFilter && entry.boards && !entry.boards.includes(boardFilter.id)) return [];
    const lesson = entry.kind === "lesson" || entry.kind === "code" ? lessons.get(entry.route.split("/")[2] ?? "") : undefined;
    if (mode && (!lesson || !modesOfEntry(lesson).includes(mode))) return [];
    const topics = lesson?.kind === "lesson" ? [...(lesson.learn ?? []), ...(lesson.variants ?? []).flatMap((variant) => variant.learn ?? [])] : [];
    const parts = lesson ? [...kitParts(lessonKit(lesson.id))].flatMap((id) => [id, t(`home:kit.items.${id}`)]) : [];
    const heading = fold(`${entry.title[lang]} ${entry.route}`);
    const haystack = fold([heading, entry.title.en, entry.title.es, entry.text.en, entry.text.es, ...topics, ...parts].join(" "));
    if (!tokens.every((token) => haystack.includes(token))) return [];
    const score = tokens.filter((token) => heading.includes(token)).length;
    return [{ entry, lesson, score }];
  }).sort((a, b) => b.score - a.score);
  const shown = PAGE_SIZE * Math.max(1, Math.min(Math.ceil(matches.length / PAGE_SIZE), parseInt(params.get("page") ?? "1", 10) || 1));
  const update = (key: string, value: string, replace = false) => {
    const next = new URLSearchParams(params);
    if (query) next.set("q", query); // still on its way to the URL
    else next.delete("q");
    if (key !== "page") next.delete("page");
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace, preventScrollReset: true });
  };

  return (
    <div className={styles.page}>
      <title>{t("study.resources")}</title>
      <header>
        <h1>{t("study.resources")}</h1>
        <p>{t("study.searchIntro")}</p>
        <Link to={STUDY_PATH}>{t("study.title")}</Link>
      </header>
      <form role="search" className={styles.filters} onSubmit={(event) => event.preventDefault()}>
        <label>
          {t("study.search")}
          <input type="search" value={query} onChange={(event) => update("q", note("q", event.target.value).q ?? "", true)} />
        </label>
        <label>
          {t("study.resourceType")}
          <select value={kind ?? ""} onChange={(event) => update("kind", event.target.value)}>
            <option value="">{t("study.allTypes")}</option>
            {KINDS.map((item) => <option key={item} value={item}>{t(`study.kinds.${item}`)}</option>)}
          </select>
        </label>
        <label>
          {t("study.board")}
          <select value={boardFilter?.id ?? ""} onChange={(event) => update("for", event.target.value)}>
            <option value="">{t("study.allBoards")}</option>
            {boards.map((board) => <option key={board.id} value={board.id}>{board.name}</option>)}
          </select>
        </label>
        <label>
          {t("study.availableModes")}
          <select value={mode ?? ""} onChange={(event) => update("mode", event.target.value)}>
            <option value="">{t("study.allModes")}</option>
            {MODES.map((item) => <option key={item} value={item}>{t(`study.modes.${item}`)}</option>)}
          </select>
        </label>
      </form>
      <p role="status">{matches.length ? t("study.resultCount", { count: matches.length }) : t("study.noResults")}</p>
      <ul className={styles.results}>
        {matches.slice(0, shown).map(({ entry, lesson }) => {
          const names = boards.filter((board) => entry.boards?.includes(board.id));
          const destination = names.find((board) => board.id === boardFilter?.id)
            ?? names.find((board) => board.id === active.id) ?? names[0];
          const language = entry.kind === "theory" || entry.kind === "tutorial" ? "en" : undefined;
          return (
            <li key={entry.route} className={styles.card}>
              <h2>
                <Link to={{ pathname: entry.route, search: destination ? new URLSearchParams({ board: destination.id }).toString() : "" }} lang={language}>
                  {entry.title[lang]}
                </Link>
              </h2>
              <span className={styles.details}>
                {t(`study.kinds.${entry.kind}`)}
                {language ? ` · ${t("study.inEnglish")}` : ""}
                {names.length ? ` · ${names.map((board) => board.display.short).join(" / ")}` : ""}
                {lesson ? ` · ${modesOfEntry(lesson).map((item) => t(`study.modes.${item}`)).join(" · ")}` : ""}
              </span>
              <p>{entry.text[lang]}</p>
            </li>
          );
        })}
      </ul>
      {shown < matches.length ? (
        <button type="button" onClick={() => update("page", String(shown / PAGE_SIZE + 1))}>{t("study.more")}</button>
      ) : null}
    </div>
  );
}
