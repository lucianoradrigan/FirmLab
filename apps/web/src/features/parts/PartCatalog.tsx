import type { ModulePack } from "@firmlab/pack-schema/module";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useModuleText } from "@/features/integration/module-text";
import { isUserPart, moduleList } from "@/platform/module-registry";
import { useUserParts } from "@/platform/user-parts";
import { PartArt } from "./PartArt";
import styles from "./PartPage.module.css";

const KINDS: readonly ModulePack["kind"][] = ["actuator", "sensor", "input", "display", "peripheral", "power"];

/** Etapa 23.3: the catalogue's parts, by kind, each a card that opens its page (#/parts/:id). */
export function PartCatalog() {
  const { t } = useTranslation("parts");
  const text = useModuleText();
  useUserParts();
  const all = moduleList();
  return (
    <section className={styles.catalog} aria-labelledby="catalog-title">
      <h2 id="catalog-title">{t("catalog.title")}</h2>
      <p>{t("catalog.intro")}</p>
      <p>
        <Link to="/parts/new" className={styles.addLink}>
          {t("catalog.add")}
        </Link>{" "}
        {t("catalog.addHint")}
      </p>
      <p>
        <Link to="/parts/chip" className={styles.addLink}>
          {t("catalog.chip")}
        </Link>{" "}
        {t("catalog.chipHint")}
      </p>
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
                      {(m.simulation.part || m.simulation.run) && <small className={styles.newTag}>{t("catalog.tryable")}</small>}
                      {isUserPart(m.id) && <small className={styles.newTag}>{t("catalog.added")}</small>}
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
