import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { Board } from "@/domain/board";
import { boardStore, useActiveBoard } from "@/platform/board-store";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { BoardThumb } from "./BoardThumb";
import styles from "./OtherBoardNotice.module.css";
import { GUIDED_PATH } from "@/features/labs/paths";

/**
 * In place of content written for another board: says whose it is, offers to switch, and lists
 * what the active board has instead. Never shows the other board's data under the active one.
 */
export function OtherBoardNotice({
  title,
  body,
  owner,
  children,
}: {
  /** "This lab is for the ESP32-S3 DevKitC-1". */
  title: string;
  body: string;
  /** The board the content belongs to, if one does: the switch button puts it on the bench. */
  owner?: Board | undefined;
  /** What the active board has instead (links). */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const active = useActiveBoard();
  return (
    <section className={styles.notice} aria-labelledby="other-board-title">
      <title>{t("titles.otherBoard", { title })}</title>
      {owner ? (
        <div className={styles.thumb}>
          <BoardThumb board={owner} />
        </div>
      ) : null}
      <div className={styles.text}>
        <h2 id="other-board-title">{title}</h2>
        <p>{body}</p>
        <div className={styles.actions}>
          {owner ? (
            <Button onClick={() => boardStore.set(owner.id)}>
              <Icon name="module" size={16} /> {t("otherBoard.switch", { board: owner.display.short })}
            </Button>
          ) : null}
          <Link className={styles.link} to={GUIDED_PATH}>
            {t("otherBoard.labsOf", { board: active.display.short })}
          </Link>
        </div>
        {children}
      </div>
    </section>
  );
}
