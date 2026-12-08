import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/ui/Icon";
import { assistantChat } from "./assistant-open";
import { MOMENT_MS } from "./avatar-state";
import { DrSieteAvatar } from "./DrSieteAvatar";
import styles from "./MeetRadrigan.module.css";

/**
 * Home: "Meet PhD Radrigan" (Etapa 13.10). He waves once when the page opens, says who he is in
 * one line, and the button opens his chat. The heading names him, so the drawing is decorative.
 */
export function MeetRadrigan() {
  const { t } = useTranslation("assistant");
  const [waving, setWaving] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaving(false), MOMENT_MS.waving);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <section aria-labelledby="meet-title" className={styles.meet}>
      <DrSieteAvatar state={waving ? "waving" : "idle"} size={200} framing="full" />
      <div className={styles.text}>
        <h2 id="meet-title" className={styles.title}>
          {t("meet.title")}
        </h2>
        <p>{t("meet.text")}</p>
        <button type="button" className={styles.open} onClick={assistantChat.open}>
          <Icon name="bulb" size={18} /> {t("meet.open")}
        </button>
      </div>
    </section>
  );
}
