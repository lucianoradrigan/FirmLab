import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import { type ProjectState } from "@/domain/integration";
import { pinMapCode } from "@/domain/project-wiring";
import { catalog } from "@/platform/module-registry";
import { GeneratedCode } from "./GeneratedCode";
import styles from "./Integration.module.css";

/** One program per board, saved in the project; the pin map from the wiring is one click away. */
export function ProjectCode(props: {
  readonly name: string;
  readonly state: ProjectState;
  readonly boards: readonly Board[];
  readonly onCode: (board: string, code: string) => void;
  /** Etapa 20.6: the board of the part chosen in another view. */
  readonly focusBoard?: string;
}) {
  const { t } = useTranslation("integration");
  const { state, boards } = props;
  const [chosen, setChosen] = useState(props.focusBoard ?? "");
  // A part chosen in another view brings its board here (React's "adjust state on a prop change").
  const [seenFocus, setSeenFocus] = useState(props.focusBoard);
  if (props.focusBoard !== seenFocus) {
    setSeenFocus(props.focusBoard);
    if (props.focusBoard) setChosen(props.focusBoard);
  }
  const board = boards.find((b) => b.id === chosen) ?? boards[0];
  if (!board) return null;
  const map = pinMapCode(state, board.id, catalog);
  const code = state.code?.[board.id] ?? "";
  return (
    <section aria-labelledby="code-title" className={styles.section}>
      <div className={styles.sectionHead}>
        <h3 id="code-title">{t("code.title")}</h3>
        <p>{t("code.hint")}</p>
      </div>
      <div className={styles.fileRow}>
        <label className={styles.field}>
          <span>{t("code.board")}</span>
          <select value={board.id} onChange={(e) => setChosen(e.target.value)}>
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.display.short}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles.secondary} onClick={() => props.onCode(board.id, `${map}\n${code}`)}>
          {t("code.insert")}
        </button>
      </div>
      <details>
        <summary>{t("code.preview")}</summary>
        <figure className={styles.code}>
          <pre dir="ltr">
            <code>{map}</code>
          </pre>
        </figure>
      </details>
      <label className={styles.field}>
        <span className="visually-hidden">{t("code.title")}</span>
        <textarea
          className={styles.codeArea}
          dir="ltr"
          spellCheck={false}
          rows={12}
          value={code}
          placeholder={t("code.placeholder")}
          onChange={(e) => props.onCode(board.id, e.target.value)}
        />
      </label>
      <GeneratedCode name={props.name} state={state} board={board.id} code={code} onUse={(text) => props.onCode(board.id, text)} />
    </section>
  );
}
