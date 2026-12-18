import { useTranslation } from "react-i18next";
import styles from "./Colegio.module.css";

/** Etapa 24.3: the words of the Colegio projects, in one or two short sentences each. */
export function GlossaryPage() {
  const { t, i18n } = useTranslation("colegio");
  const terms = (t("glossary.terms", { returnObjects: true }) as unknown as readonly { term: string; text: string }[]) ?? [];
  const sorted = [...terms].sort((a, b) => a.term.localeCompare(b.term, i18n.language));
  return (
    <section className={styles.page} aria-labelledby="glossary-title">
      <h1 id="glossary-title">{t("glossary.title")}</h1>
      <p className={styles.lead}>{t("glossary.lead")}</p>
      <dl className={styles.glossary}>
        {sorted.map((g) => (
          <div key={g.term}>
            <dt>{g.term}</dt>
            <dd>{g.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
