import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import { isUserBoard } from "@/platform/board-registry";
import { useCanEditBoards } from "@/platform/board-store";
import { Button } from "@/ui/Button";
import { deleteBoard } from "./api";
import styles from "./wizard.module.css";

/** On a board added through the web, for those who may: remove it (asks first). */
export function DeleteBoardButton({ board }: { board: Board }) {
  const { t } = useTranslation("kit");
  const canEdit = useCanEditBoards();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!canEdit || !isUserBoard(board.id)) return null;
  if (!confirming)
    return (
      <Button onClick={() => setConfirming(true)}>{t("delete.button")}</Button>
    );
  return (
    <div className={styles.confirm} role="group" aria-label={t("delete.button")}>
      <p>{t("delete.confirm", { name: board.name })}</p>
      <Button
        onClick={() => {
          setFailed(false);
          void deleteBoard(board.id).then((ok) => setFailed(!ok));
        }}
      >
        {t("delete.yes")}
      </Button>
      <Button onClick={() => setConfirming(false)}>{t("delete.no")}</Button>
      {failed ? (
        <p className={styles.error} role="alert">
          {t("delete.failed")}
        </p>
      ) : null}
    </div>
  );
}
