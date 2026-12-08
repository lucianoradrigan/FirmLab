import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { PlatformLink } from "@/domain/assistant/assistant-api";
import type { CodeLanguage } from "@/domain/assistant/blocks";
import { tokenize } from "@/domain/code/tokenize";
import styles from "./assistant.module.css";

interface ExampleCodeProps {
  readonly code: string;
  readonly language: CodeLanguage;
  /** Where the idea is explained: the first "where to look" page, when there is one. */
  readonly source: PlatformLink | undefined;
  readonly onFollow: () => void;
}

/**
 * One short example from PhD Radrigan (Etapa 11.6): highlighted like the lab code reader, labelled
 * as an example to adapt, and followed by the page that explains it.
 */
export function ExampleCode({ code, language, source, onFollow }: ExampleCodeProps) {
  const { t } = useTranslation("assistant");
  const lines = language === "cpp" || language === "python" ? tokenize(code, language) : null;
  return (
    <figure className={styles.example}>
      <figcaption className={styles.exampleLabel}>{t("example.label")}</figcaption>
      <pre className={styles.exampleCode}>
        <code>
          {lines
            ? lines.map((line, i) => (
                <span key={i}>
                  {line.map((token, j) =>
                    token.kind === "space" || token.kind === "ident" || token.kind === "op" ? (
                      token.text
                    ) : (
                      <span key={j} className={styles[`syn-${token.kind}`]}>
                        {token.text}
                      </span>
                    ),
                  )}
                  {i < lines.length - 1 ? "\n" : null}
                </span>
              ))
            : code}
        </code>
      </pre>
      {source ? (
        <p className={styles.exampleSource}>
          {t("example.explained")}{" "}
          <Link to={source.route} onClick={onFollow}>
            {source.title}
          </Link>
        </p>
      ) : null}
    </figure>
  );
}
