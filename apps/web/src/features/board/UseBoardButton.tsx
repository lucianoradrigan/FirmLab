import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import { boardStore, useActiveBoard } from "@/platform/board-store";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import styles from "./UseBoardButton.module.css";

/** Puts a board on the reader's bench: the labs, the pinout and the 3D model follow it. */
export function UseBoardButton({ board }: { board: Board }) {
  const { t } = useTranslation();
  const chosen = useActiveBoard();
  if (chosen.id === board.id)
    return (
      <p className={styles.current} role="status">
        <Icon name="check" size={16} />
        {t("boards.current")}
      </p>
    );
  return (
    <Button onClick={() => boardStore.set(board.id)}>
      {t("boards.use", { board: board.display.short })}
    </Button>
  );
}
