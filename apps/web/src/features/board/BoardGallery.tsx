import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { Board } from "@/domain/board";
import { SUPPORT_LEVELS, reaches } from "@/domain/board-support";
import { isUserBoard } from "@/platform/board-registry";
import { boardStore, useBoardList, useActiveBoard } from "@/platform/board-store";
import { Icon } from "@/ui/Icon";
import { BoardThumb } from "./BoardThumb";
import styles from "./BoardGallery.module.css";

/**
 * Every board the platform knows, as cards: the packs in packs/boards and the boards added through
 * the API. Picking one puts it on the reader's bench (the labs, pinout and 3D model follow it) and
 * opens its page. The last card adds a board.
 */
/** The Placas page's comparison picks: which boards are ticked, and whether more may be. */
export interface ComparePicks {
  readonly selected: readonly string[];
  readonly full: boolean;
  readonly toggle: (id: string) => void;
}

export function BoardGallery({ headingLevel = 3, compare }: { headingLevel?: 2 | 3; compare?: ComparePicks }) {
  const { t } = useTranslation();
  const boards = useBoardList();
  const chosen = useActiveBoard();
  const Heading = `h${headingLevel}` as const;
  return (
    <ul className={styles.gallery}>
      {boards.map((board) => (
        <li key={board.id} className={styles.card} data-active={board.id === chosen.id || undefined}>
          <BoardThumb board={board} />
          <Heading className={styles.name}>
            <Link
              to={`/boards/${board.id}`}
              className={styles.pick}
              onClick={() => boardStore.set(board.id)}
              aria-describedby={`board-meta-${board.id}`}
            >
              {board.display.short}
            </Link>
          </Heading>
          <p id={`board-meta-${board.id}`} className={styles.meta}>
            {board.vendor} · {board.display.variant}
            {board.id === chosen.id ? (
              <span className={styles.active}>
                <Icon name="check" size={14} /> {t("gallery.active")}
              </span>
            ) : null}
          </p>
          <Badges board={board} />
          {compare ? (
            <label className={styles.compare}>
              <input
                type="checkbox"
                checked={compare.selected.includes(board.id)}
                disabled={compare.full && !compare.selected.includes(board.id)}
                onChange={() => compare.toggle(board.id)}
              />
              {t("gallery.compare")}
            </label>
          ) : null}
        </li>
      ))}
      <li className={styles.card} data-add>
        <Link to="/boards/new" className={styles.add}>
          <span className={styles.plus} aria-hidden="true">
            +
          </span>
          <span className={styles.addName}>{t("gallery.add")}</span>
          <span className={styles.meta}>{t("gallery.addHint")}</span>
        </Link>
      </li>
    </ul>
  );
}

function Badges({ board }: { board: Board }) {
  const { t } = useTranslation();
  return (
    <ul className={styles.badges} aria-label={t("gallery.support")}>
      {SUPPORT_LEVELS.filter((level) => reaches(board, level)).map((level) => (
        <li key={level} data-level={level} title={t(`gallery.levelHint.${level}`)}>
          {t(`gallery.level.${level}`)}
        </li>
      ))}
      {board.type === "module" ? <li data-level="custom">{t("gallery.module")}</li> : null}
      {board.type === "custom" || isUserBoard(board.id) ? <li data-level="custom">{t("gallery.custom")}</li> : null}
    </ul>
  );
}
