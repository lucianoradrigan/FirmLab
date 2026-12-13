import { type RefObject, useId } from "react";
import { useTranslation } from "react-i18next";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import styles from "./emulator.module.css";

interface SourceEditorProps {
  readonly files: readonly string[];
  readonly file: string;
  readonly onFile: (file: string) => void;
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly edited: ReadonlySet<string>;
  readonly area: RefObject<HTMLTextAreaElement | null>;
  /** Read only (Etapa 17.5: an ESP32 sensor lab with no compiler, the Lite profile). */
  readonly readOnly?: boolean;
}

/**
 * The lab's source, editable. A plain textarea on purpose: it is accessible, works on a phone, and
 * the code reader (#/code) is where the guide explains the code; here the student changes it.
 */
export function SourceEditor({ files, file, onFile, text, onText, edited, area, readOnly = false }: SourceEditorProps) {
  const { t } = useTranslation("emulator");
  const id = useId();
  return (
    <div className={styles.editor}>
      {files.length > 1 && (
        <ChoiceGroup
          label={t("editor.files")}
          value={file}
          onChange={onFile}
          choices={files.map((f) => ({
            key: f,
            label: edited.has(f) ? `${f} · ${t("editor.edited")}` : f,
          }))}
        />
      )}
      <label htmlFor={id} className={styles.editorLabel}>
        {t("editor.label", { file })}
        {files.length === 1 && edited.has(file) && <span className={styles.badge}>{t("editor.edited")}</span>}
      </label>
      <textarea
        id={id}
        ref={area}
        className={styles.code}
        dir="ltr"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        rows={14}
        value={text}
        readOnly={readOnly}
        onChange={(e) => onText(e.target.value)}
      />
    </div>
  );
}
