import { useTranslation } from "react-i18next";
import { Icon, type IconName } from "@/ui/Icon";
import { BoardSwitcher } from "./BoardSwitcher";
import styles from "./BoardBar.module.css";

/**
 * The top of a section that depends on the board (labs, datasheet): what the section is, in one
 * plain sentence, and the board it shows, with the menu to change it.
 */
export function BoardBar({ section, icon }: { section: "labs" | "chip"; icon: IconName }) {
  const { t } = useTranslation();
  return (
    <div className={styles.bar}>
      <p className={styles.what}>
        <Icon name={icon} size={18} />
        <span>
          <b>{t(`boardBar.${section}.name`)}</b> {t(`boardBar.${section}.text`)}
        </span>
      </p>
      <div className={styles.pick}>
        <span className={styles.label}>{t("boardBar.board")}</span>
        <BoardSwitcher />
      </div>
    </div>
  );
}
