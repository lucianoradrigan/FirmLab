import type { KitPin } from "@embedded-ia/pack-schema/kit";
import { useTranslation } from "react-i18next";
import { BoardPinout } from "@/features/board/BoardPinout";
import { BoardSignalsProvider } from "@/features/board/board-signals";
import { BoardContext } from "@/platform/use-board";
import type { KitDraft } from "./draft";
import { previewBoard } from "./preview";
import styles from "./wizard.module.css";

/** pins.csv as a table and as the header diagram the board page will show. */
export function PinPreview({ draft, pins }: { draft: KitDraft; pins: readonly KitPin[] }) {
  const { t } = useTranslation("kit");
  const board = previewBoard(draft, pins, {});
  if (!pins.length) return <p className={styles.hint}>{t("pins.empty")}</p>;
  return (
    <div className={styles.preview}>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption>{t("pins.table", { count: pins.length })}</caption>
          <thead>
            <tr>
              <th scope="col">{t("pins.col.line")}</th>
              <th scope="col">{t("pins.col.header")}</th>
              <th scope="col">{t("pins.col.position")}</th>
              <th scope="col">{t("pins.col.label")}</th>
              <th scope="col">{t("pins.col.mcuPin")}</th>
              <th scope="col">{t("pins.col.type")}</th>
            </tr>
          </thead>
          <tbody>
            {pins.map((p) => (
              <tr key={p.line}>
                <td>{p.line}</td>
                <td>{p.header}</td>
                <td>{p.position}</td>
                <td>{p.label}</td>
                <td>{p.mcuPin ?? ""}</td>
                <td>{p.type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {board ? (
        <BoardContext value={board}>
          <BoardSignalsProvider>
            <BoardPinout pins={[]} usb={false} boot={false} />
          </BoardSignalsProvider>
        </BoardContext>
      ) : null}
    </div>
  );
}
