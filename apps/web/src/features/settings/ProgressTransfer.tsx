import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { exportProgress, importProgress, progressFileName } from "@/platform/progress-file";
import styles from "./SettingsPage.module.css";

/**
 * Download the reader's progress as a file and load it back, here or on another computer
 * (Etapa 12.5). Loading replaces what this browser has for the same keys, then reloads the guide so
 * every screen reads it.
 */
export function ProgressTransfer({ reload = () => window.location.reload() }: { readonly reload?: () => void }) {
  const { t } = useTranslation("settings");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const download = () => {
    const blob = new Blob([JSON.stringify(exportProgress(localStorage), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = progressFileName();
    link.click();
    URL.revokeObjectURL(url);
  };

  const load = async (file: File) => {
    const result = importProgress(localStorage, await file.text());
    if (result.ok) {
      setMessage(t("transfer.loaded", { count: result.keys }));
      reload();
    } else {
      setMessage(t(`transfer.error.${result.reason}`));
    }
  };

  return (
    <div className={styles.resets}>
      <button type="button" className={styles.cancel} onClick={download}>
        {t("transfer.download")}
      </button>
      <button type="button" className={styles.cancel} onClick={() => input.current?.click()} aria-describedby={message ? `${id}-msg` : undefined}>
        {t("transfer.load")}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        aria-label={t("transfer.load")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void load(file);
        }}
      />
      {message && (
        <p id={`${id}-msg`} role="status">
          {message}
        </p>
      )}
    </div>
  );
}
