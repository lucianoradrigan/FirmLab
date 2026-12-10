import type { ProtocolPack } from "@firmlab/pack-schema/protocol";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { LabsCrumbs } from "@/features/labs/LabsCrumbs";
import { BLOCKS } from "@/platform/block-registry";
import { PROTOCOLS } from "@/platform/protocol-registry";
import { protocolPath } from "./paths";
import { pickLang } from "./pick";
import styles from "./Protocols.module.css";

/**
 * One protocol's card: what it is, its facts and ports, the ideas to get right, the usual
 * mistakes, where the course uses it and where it can be tried, and the standard behind it.
 */
export function ProtocolPage({ protocol: p, chipHasBlock }: { readonly protocol: ProtocolPack; readonly chipHasBlock: boolean }) {
  const { t, i18n } = useTranslation("home");
  const lang = pickLang(i18n.language);
  return (
    <article className={styles.page} aria-labelledby="protocol-title">
      <LabsCrumbs current="protocols" item={p.name[lang]} />
      <header className={styles.head}>
        <p className={styles.kicker}>{t(`protocols.layers.${p.layer}`)}</p>
        <h2 id="protocol-title" className={styles.title}>
          {p.name[lang]}
        </h2>
        <p className={styles.lead}>{p.summary[lang]}</p>
      </header>

      <dl className={styles.facts}>
        {p.facts.map((f) => (
          <div key={f.label.en}>
            <dt>{f.label[lang]}</dt>
            <dd>{f.value[lang]}</dd>
          </div>
        ))}
        {(p.ports ?? []).map((port) => (
          <div key={`${port.over}-${port.number}`}>
            <dt>{t("protocols.port", { over: port.over.toUpperCase() })}</dt>
            <dd>
              <code>{port.number}</code> {port.note[lang]}
            </dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="concepts-title" className={styles.section}>
        <h3 id="concepts-title">{t("protocols.concepts")}</h3>
        <ul className={styles.list}>
          {p.concepts[lang].map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="pitfalls-title" className={styles.section}>
        <h3 id="pitfalls-title">{t("protocols.pitfalls")}</h3>
        <ul className={styles.list}>
          {p.pitfalls[lang].map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="course-title" className={styles.section}>
        <h3 id="course-title">{t("protocols.inCourse")}</h3>
        {p.labs.length ? (
          <p>
            {t("protocols.labs")}{" "}
            {p.labs.map((id, i) => (
              <span key={id}>
                {i ? ", " : ""}
                <Link to={`/lessons/${id}`}>{id}</Link>
              </span>
            ))}
          </p>
        ) : null}
        {p.blocks.length ? (
          <ul className={styles.list}>
            {p.blocks.map((id) => {
              const block = BLOCKS.get(id);
              return (
                <li key={id}>
                  <code>{id}</code>
                  {block ? ` · ${block.name[lang]} (${t(`protocols.language.${block.language}`)})` : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        <p className={styles.muted}>
          {p.simulation.engines.length
            ? t("protocols.triedOn", { list: p.simulation.engines.map((e) => t(`protocols.engines.${e}`)).join(", ") })
            : t("protocols.notSimulated")}{" "}
          {p.simulation.note[lang]}
        </p>
        {p.chipBlock && chipHasBlock ? (
          <p>
            <Link to={`/datasheet/blocks/${p.chipBlock}`}>{t("protocols.chipBlock")}</Link>
          </p>
        ) : null}
      </section>

      {p.related.length ? (
        <section aria-labelledby="related-title" className={styles.section}>
          <h3 id="related-title">{t("protocols.related")}</h3>
          <ul className={styles.chips}>
            {p.related.map((id) => {
              const r = PROTOCOLS.get(id);
              return r ? (
                <li key={id}>
                  <Link to={protocolPath(id)}>{r.name[lang]}</Link>
                </li>
              ) : null;
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="standard-title" className={styles.section}>
        <h3 id="standard-title">{t("protocols.standard")}</h3>
        <p>
          <a href={p.standard.url} target="_blank" rel="noreferrer">
            {p.standard.title}
          </a>
        </p>
        <ul className={styles.list}>
          {p.standard.cite.map((c) => (
            <li key={c.what}>
              {c.what}: <span className={styles.muted}>{c.where}</span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
