import { useTranslation } from "react-i18next";
import { Icon } from "@/ui/Icon";
import { theoryOriginal } from "./theory-language";
import styles from "./theory.module.css";

interface TranslationNoteProps {
  /** The Spanish text is on screen; otherwise the English original is, because the reader asked for it. */
  readonly spanish: boolean;
  readonly reviewed: boolean;
  /** Texts still in English because the handbook changed after they were translated. */
  readonly pending: number;
}

/** Over a translated section: that nobody has reviewed it yet, and the way to the English original. */
export function TranslationNote({ spanish, reviewed, pending }: TranslationNoteProps) {
  const { t } = useTranslation("theory");
  return (
    <div className={styles.translation} role="note">
      <Icon name="book" size={16} />
      <p>
        {spanish ? (
          <>
            {reviewed ? null : (
              <>
                <strong>{t("translation.draft")}</strong> {t("translation.draftWhy")}{" "}
              </>
            )}
            {t("translation.drawings")} {pending ? t("translation.pending", { count: pending }) : null}
          </>
        ) : (
          t("translation.reading")
        )}
      </p>
      <button type="button" onClick={() => theoryOriginal.set(spanish)}>
        {t(spanish ? "translation.original" : "translation.back")}
      </button>
    </div>
  );
}
