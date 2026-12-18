import type { ModulePack } from "@firmlab/pack-schema/module";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useModuleText } from "@/features/integration/module-text";
import { moduleList } from "@/platform/module-registry";
import { PartArt } from "./PartArt";
import styles from "./PartPage.module.css";

const KINDS: readonly ModulePack["kind"][] = ["actuator", "sensor", "input", "display", "peripheral"];

/** Etapa 23.3: the catalogue's parts, by kind, each a card that opens its page (#/parts/:id). */
export function PartCatalog() {
  const { t } = useTranslation("parts");
  const text = useModuleText();
  const all = moduleList();
  return (
    <section className={styles.catalog} aria-labelledby="catalog-title">
      <h2 id="catalog-title">{t("catalog.title")}</h2>
      <p>{t("catalog.intro")}</p>
      {KINDS.map((kind) => {
        const parts = all.filter((m) => m.kind === kind);
        if (parts.length === 0) return null;
        return (
          <section key={kind} aria-labelledby={`kind-${kind}`}>
            <h3 id={`kind-${kind}`}>{t(`kind.${kind}`)}</h3>
            <ul className={styles.cards}>
              {parts.map((m) => (
                <li key={m.id}>
                  <Link to={`/parts/${m.id}`} className={styles.card}>
                    <PartArt module={m} size={72} />
                    <span>
                      <b>{text.name(m.id)}</b>
                      <small>{t(`bus.${m.bus}`)}</small>
                      {m.simulation.part && <small className={styles.newTag}>{t("catalog.tryable")}</small>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
