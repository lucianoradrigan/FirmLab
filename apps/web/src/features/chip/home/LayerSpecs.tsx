import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@/ui/Icon";
import { useNumber } from "../hooks/use-format";
import type { LayerSpec } from "../scenes/descent-specs";
import styles from "./home.module.css";

/**
 * Beside a layer's card (Etapa 15.6): what the chip on the active board brings at that layer, its
 * numbers, its package or its die's blocks by family, so switching board shows how they differ.
 */
export function LayerSpecs({ layer, specs }: { layer: string; specs: readonly LayerSpec[] }) {
  const { t } = useTranslation("chip");
  const num = useNumber();
  if (!specs.length) return null;
  const title = layer === "package" ? t("home.specs.package") : layer === "die" ? t("home.specs.die") : t("home.specs.title");
  return (
    <section className={styles.specs} aria-label={title}>
      <h3 className={styles.specsTitle}>{title}</h3>
      <dl className={styles.specList}>
        {specs.map((s) => {
          switch (s.kind) {
            case "number":
              return (
                <div key={s.id} className={styles.spec}>
                  <dt>{s.label}</dt>
                  <dd>
                    <strong>{num(s.value)}</strong> {s.unit}
                  </dd>
                </div>
              );
            case "package":
              return (
                <div key={s.field} className={styles.spec}>
                  <dt>{t(`home.specs.${s.field}`)}</dt>
                  <dd>
                    <strong>
                      {s.field === "kind"
                        ? t(`home.specs.kinds.${s.value}`)
                        : s.field === "body"
                          ? t("home.specs.mm", { value: s.value.map((x) => num(x)).join(" × ") })
                          : s.field === "pitch"
                            ? t("home.specs.mm", { value: num(s.value) })
                            : num(s.value)}
                    </strong>
                  </dd>
                </div>
              );
            case "family":
              return (
                <div
                  key={s.family}
                  className={styles.spec}
                  data-family
                  style={{ "--fam": `var(--fam-${s.family})` } as CSSProperties}
                >
                  <dt>
                    <Icon name={`fam-${s.family}`} size={15} /> {t(`scenes.families.${s.family}`)}
                  </dt>
                  <dd>
                    <strong>{num(s.count)}</strong>
                  </dd>
                </div>
              );
            case "noDrawing":
              return null;
          }
        })}
      </dl>
      {specs.some((s) => s.kind === "noDrawing") ? <p className={styles.specNote}>{t("home.specs.noDrawing")}</p> : null}
    </section>
  );
}
