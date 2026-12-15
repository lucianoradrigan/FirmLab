import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { boardGroups } from "@/domain/board";
import { boardStore, useActiveBoard, useBoardList } from "@/platform/board-store";
import { Icon } from "@/ui/Icon";
import { PROJECTS_PATH } from "@/features/integration/paths";
import { BoardThumb } from "./BoardThumb";
import { SensorMenuGroup } from "./sensors/SensorMenuGroup";
import styles from "./BoardSwitcher.module.css";

/**
 * The active board and a menu to switch, in the bar of the sections that depend on it (BoardBar:
 * labs, datasheet). Every screen follows the choice (platform/board-store). A menu button, like the language menu:
 * arrows move, Enter picks, Escape or a click outside closes and focus returns to the button.
 */
export function BoardSwitcher() {
  const { t } = useTranslation();
  const board = useActiveBoard();
  const boards = useBoardList();
  const { key: page } = useLocation();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === page;
  const setOpen = (next: boolean) => setOpenOn(next ? page : null);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>("[aria-checked='true']")?.focus();
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenOn(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>("[role^='menuitem']") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      items.at(i % items.length)?.focus();
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(-1);
    else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div className={styles.wrap} ref={root}>
      <button
        ref={button}
        type="button"
        className={styles.button}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("switcher.button", { board: board.display.short })}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className={styles.thumb} aria-hidden="true">
          <BoardThumb board={board} />
        </span>
        <span className={styles.name} data-board-name>
          {board.display.short}
        </span>
        <Icon name="chevron" size={14} />
      </button>
      {open ? (
        <ul ref={list} id={id} role="menu" aria-label={t("switcher.label")} className={styles.menu} onKeyDown={onKey}>
          {boardGroups(boards).map((g) => (
            <li key={g.key} role="none">
              <p className={styles.group} id={`${id}-${g.key}`}>
                {t(`switcher.groups.${g.key}`)}
              </p>
              <ul role="group" aria-labelledby={`${id}-${g.key}`} className={styles.groupList}>
                {g.boards.map((b) => (
                  <li key={b.id} role="none">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={b.id === board.id}
                      tabIndex={-1}
                      className={styles.item}
                      onClick={() => {
                        boardStore.set(b.id);
                        close();
                      }}
                    >
                      <span className={styles.itemThumb} aria-hidden="true">
                        <BoardThumb board={b} />
                      </span>
                      <span className={styles.names}>
                        <span className={styles.short}>{b.display.short}</span>
                        <span className={styles.meta}>
                          {b.vendor} · {b.display.variant}
                        </span>
                      </span>
                      {b.id === board.id ? <Icon name="check" size={16} stroke={2.4} /> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
          <SensorMenuGroup id={id} css={styles} onPick={() => setOpen(false)} />
          <li role="none">
            <hr className={styles.rule} />
            <Link role="menuitem" tabIndex={-1} className={styles.item} to={PROJECTS_PATH} onClick={() => setOpen(false)}>
              <Icon name="fam-connectivity" size={18} />
              <span className={styles.names}>
                <span className={styles.short}>{t("switcher.integration")}</span>
                <span className={styles.meta}>{t("switcher.integrationMeta")}</span>
              </span>
            </Link>
          </li>
          <li role="none">
            <Link role="menuitem" tabIndex={-1} className={styles.item} to="/boards" onClick={() => setOpen(false)}>
              {t("switcher.all")}
            </Link>
          </li>
        </ul>
      ) : null}
    </div>
  );
}
