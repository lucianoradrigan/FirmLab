import type { Diagnosis } from "@firmlab/sim-core/diagnosis";
import { useTranslation } from "react-i18next";
import { usePublishDiagnoses } from "@/features/assistant/screen-context";
import styles from "./Diagnoses.module.css";

/**
 * Línea T, T5.2: what the rules found wrong, in words, next to where it happens. It needs no tutor and
 * no server; the tutor gets the same finding as a fact (screen-context).
 */
export function Diagnoses({ list, quiet }: { readonly list: readonly Diagnosis[]; /** The page already says it its own way: only tell the tutor. */ readonly quiet?: boolean }) {
  const { t, i18n } = useTranslation("common");
  usePublishDiagnoses(list);
  if (quiet) return null;
  return (
    <div role="status">
      {list.length ? (
        <ul className={styles.list} aria-label={t("diagnosis.title")}>
          {list.map((d) => {
            const [a = "", b = ""] = d.names;
            const facts = Object.fromEntries(Object.entries(d.evidence).map(([k, v]) => [k, typeof v === "number" ? v.toLocaleString(i18n.language) : v]));
            return (
              <li key={`${d.code} ${d.names.join(" ")} ${d.evidence["address"] ?? ""}`}>
                {d.names.length ? <span className={styles.where}>{d.names.join(d.code === "rf-collision" ? ", " : " → ")}</span> : null}
                <strong>{t(`diagnosis.codes.${d.code}.what`)}</strong> {t(`diagnosis.codes.${d.code}.fix`, { ...facts, a, b })}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
