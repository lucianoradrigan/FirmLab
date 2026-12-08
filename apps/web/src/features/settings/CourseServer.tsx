import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { courseServer, launcherCourseServer, setCourseServer, typedCourseServer } from "@/platform/services";
import styles from "./SettingsPage.module.css";

/**
 * Where compiling, emulation, the KiCad check and PhD Radrigan run (Etapa 12.1): this install's own
 * services, or a course server. The page reloads after a change, so every service starts over
 * against the new address (nothing of the reader's progress lives on the server).
 */
export function CourseServer({ reload = () => window.location.reload() }: { readonly reload?: () => void }) {
  const { t } = useTranslation("settings");
  const id = useId();
  const [draft, setDraft] = useState(typedCourseServer);
  const [invalid, setInvalid] = useState(false);
  const current = courseServer();
  const fromLauncher = launcherCourseServer();

  const save = (value: string) => {
    if (!setCourseServer(value)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    reload();
  };

  return (
    <section className={styles.section} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className={styles.h}>
        {t("server.heading")}
      </h3>
      <p className={styles.blurb}>{t("server.blurb")}</p>
      <p role="status">
        {current === null ? (
          t("server.usingLocal")
        ) : (
          <Trans t={t} i18nKey="server.using" values={{ server: current }} components={{ code: <code /> }} />
        )}
        {fromLauncher !== null && current === fromLauncher ? ` ${t("server.fromLauncher")}` : ""}
      </p>
      <form
        className={styles.server}
        onSubmit={(event) => {
          event.preventDefault();
          save(draft);
        }}
      >
        <label htmlFor={`${id}-url`}>{t("server.label")}</label>
        <input
          id={`${id}-url`}
          type="url"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="https://embedded.example.edu"
          value={draft}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-err` : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setInvalid(false);
          }}
        />
        <button type="submit" className={styles.cancel}>
          {t("server.save")}
        </button>
        {typedCourseServer() !== "" && (
          <button type="button" className={styles.cancel} onClick={() => save("")}>
            {t("server.clear")}
          </button>
        )}
      </form>
      {invalid && (
        <p id={`${id}-err`} className={styles.error}>
          {t("server.invalid")}
        </p>
      )}
    </section>
  );
}
