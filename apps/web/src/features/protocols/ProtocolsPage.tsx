import { PROTOCOL_LAYERS } from "@firmlab/pack-schema/protocol";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { LabsCrumbs } from "@/features/labs/LabsCrumbs";
import { protocolList } from "@/platform/protocol-registry";
import { protocolPath } from "./paths";
import { pickLang } from "./pick";
import styles from "./Protocols.module.css";

/** Labs › Protocols: every protocol the blocks speak, from the wire to the message. */
export function ProtocolsPage() {
  const { t, i18n } = useTranslation("home");
  const lang = pickLang(i18n.language);
  const all = protocolList();
  return (
    <div className={styles.page}>
      <LabsCrumbs current="protocols" />
      <header className={styles.head}>
        <h2 className={styles.title}>{t("protocols.title")}</h2>
        <p className={styles.lead}>{t("protocols.lead", { count: all.length })}</p>
      </header>
      {PROTOCOL_LAYERS.map((layer) => {
        const here = all.filter((p) => p.layer === layer);
        if (!here.length) return null;
        return (
          <section key={layer} aria-labelledby={`layer-${layer}`} className={styles.section}>
            <h3 id={`layer-${layer}`}>{t(`protocols.layers.${layer}`)}</h3>
            <ul className={styles.cards}>
              {here.map((p) => (
                <li key={p.id}>
                  <Link to={protocolPath(p.id)} className={styles.card}>
                    <b>{p.name[lang]}</b>
                    <span>{p.summary[lang]}</span>
                    <span className={styles.meta}>
                      {t("protocols.uses", { blocks: p.blocks.length, labs: p.labs.length })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
