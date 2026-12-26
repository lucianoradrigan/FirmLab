import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { padNotes, WROOM_VARIANTS } from "@/domain/circuit/minimal";
import { useBoard } from "@/platform/use-board";
import styles from "./BoardPage.module.css";

/** Línea P, P4.2: a bare module's page: what it does not bring, and the pads to leave alone by variant. */
export function ModuleNote() {
  const { t } = useTranslation();
  const board = useBoard();
  if (board.type !== "module" || board.mcu !== "esp32s3") return null;
  const notes = WROOM_VARIANTS.map((v) => ({ v, pads: padNotes(v) }));
  const kinds = ["strap", "usb", "uart", "psram", "volts18"] as const;
  return (
    <section className={styles.moduleNote} aria-labelledby="board-module">
      <h3 id="board-module">{t("boardPage.module.title")}</h3>
      <p>
        {t("boardPage.module.text")} <Link to="/circuits/minimal">{t("boardPage.module.go")} →</Link>
      </p>
      <h4>{t("boardPage.module.avoid")}</h4>
      <p>{t("boardPage.module.variants")}</p>
      <ul className={styles.padNotes}>
        {notes.map(({ v, pads }) => (
          <li key={v}>
            <strong>{t(`boardPage.module.variant.${v}`)}</strong>
            <ul>
              {kinds.map((k) => {
                const list = [...pads].filter(([, kind]) => kind === k).map(([pad]) => pad);
                return list.length ? (
                  <li key={k}>
                    <code>{list.map((p) => `GPIO${p}`).join(" · ")}</code> {t(`boardPage.module.pads.${k}`)}
                  </li>
                ) : null;
              })}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
