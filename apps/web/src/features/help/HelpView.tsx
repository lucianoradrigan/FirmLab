import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { assistantChat } from "@/features/assistant/assistant-open";
import { useLocale } from "@/i18n/use-locale";
import { Icon } from "@/ui/Icon";
import { HELP_IDS, helpPage } from "./help-pages";
import type { Inline } from "./markdown";
import styles from "./help.module.css";

function Inlines({ items }: { items: readonly Inline[] }) {
  return items.map((i, k) =>
    i.kind === "strong" ? (
      <strong key={k}>{i.text}</strong>
    ) : i.kind === "code" ? (
      <code key={k}>{i.text}</code>
    ) : i.kind === "link" ? (
      i.href.startsWith("#/") ? (
        <Link key={k} to={i.href.slice(1)}>
          {i.text}
        </Link>
      ) : (
        <Fragment key={k}>{i.text}</Fragment>
      )
    ) : (
      <Fragment key={k}>{i.text}</Fragment>
    ),
  );
}

/** #/help: every guide, as cards. */
export function HelpIndex() {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <section className={styles.page} aria-labelledby="help-title">
      <title>{t("titles.help")}</title>
      <header>
        <h2 id="help-title">{t("help.title")}</h2>
        <p>{t("help.intro")}</p>
      </header>
      <ul className={styles.cards}>
        {HELP_IDS.map((id) => {
          const page = helpPage(id, locale);
          return page ? (
            <li key={id}>
              <h3>
                <Link to={`/help/${id}`}>{page.title}</Link>
              </h3>
              <p>{page.summary}</p>
            </li>
          ) : null;
        })}
      </ul>
      <AskDrSiete />
    </section>
  );
}

/** #/help/:helpId: one guide, with the others beside it. */
export function HelpArticle({ id }: { id: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const page = helpPage(id, locale);
  if (!page) return null;
  return (
    <div className={styles.layout}>
      <nav aria-label={t("help.others")} className={styles.side}>
        <Link to="/help" className={styles.back}>
          <Icon name="back" size={16} /> {t("help.all")}
        </Link>
        <ul>
          {HELP_IDS.map((other) => (
            <li key={other}>
              <Link to={`/help/${other}`} aria-current={other === id ? "page" : undefined}>
                {helpPage(other, locale)?.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <article className={styles.article} aria-labelledby="help-article-title">
        <title>{t("titles.helpPage", { title: page.title })}</title>
        <h2 id="help-article-title">{page.title}</h2>
        <p className={styles.summary}>{page.summary}</p>
        {page.blocks.map((b, k) =>
          b.kind === "h2" ? (
            <h3 key={k} id={b.id}>
              {b.text}
            </h3>
          ) : b.kind === "h3" ? (
            <h4 key={k} id={b.id}>
              {b.text}
            </h4>
          ) : b.kind === "p" ? (
            <p key={k}>
              <Inlines items={b.inlines} />
            </p>
          ) : b.kind === "ul" ? (
            <ul key={k}>
              {b.items.map((item, j) => (
                <li key={j}>
                  <Inlines items={item} />
                </li>
              ))}
            </ul>
          ) : (
            <ol key={k}>
              {b.items.map((item, j) => (
                <li key={j}>
                  <Inlines items={item} />
                </li>
              ))}
            </ol>
          ),
        )}
        <AskDrSiete />
      </article>
    </div>
  );
}

function AskDrSiete() {
  const { t } = useTranslation();
  return (
    <p className={styles.ask}>
      {t("help.ask")}{" "}
      <button type="button" className={styles.askButton} onClick={assistantChat.open}>
        {t("help.askButton")}
      </button>
    </p>
  );
}
