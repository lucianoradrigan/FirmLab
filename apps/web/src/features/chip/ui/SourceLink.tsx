import { useTranslation } from "react-i18next";
import type { SourceRef } from "@/domain/chip";
import { OFFICIAL_DOCS } from "@/features/reference/docs-map";
import { isReferenceBuilt } from "@/features/reference/queries";
import { refParam, sectionOfParam } from "@/features/reference/ref-param";
import { useReader } from "@/features/reference/ui/reader-context";
import { SectionLinkTo } from "@/features/reference/ui/SectionLinkTo";
import { useOpenSection } from "@/features/reference/use-reader-nav";
import { Icon } from "@/ui/Icon";
import { useChipContent } from "../hooks/use-chip-content";
import cite from "@/features/reference/ui/cite.module.css";
import styles from "./SourceLink.module.css";

/**
 * "Read the full section": a citation chip naming the document and section of the reference.
 * When the guide was built with the reference, the chip opens that section in the reader
 * (`?ref=`); otherwise it stays a citation, with a link to Espressif's official document.
 */
export function SourceLink({ source, compact = false }: { source: SourceRef; compact?: boolean }) {
  const { t } = useTranslation("chip");
  // A chip with its own documents (Etapa 13.9) names them and links their official PDF; the
  // reader only holds the ESP32-S3's reference.
  const own = useChipContent().about.docs;
  const ownDoc = own?.[source.doc];
  const available = !own && isReferenceBuilt();
  // The section on screen (in the reader or the book) is cited as text, not as a link to itself.
  const open = useOpenSection();
  const { sectionId: reading } = useReader();
  const id = sectionOfParam(refParam(source));
  const doc = ownDoc?.title ?? t(`source.docs.${source.doc}`);
  const pdf = own ? ownDoc?.url : OFFICIAL_DOCS[source.doc];
  const label = t("source.cite", { doc, section: source.section });
  return (
    <p className={styles.source} data-compact={compact || undefined}>
      {compact ? null : <span className={styles.lead}>{t("source.read")}</span>}
      {available && id !== null && id !== open && id !== reading ? (
        <SectionLinkTo
          id={id}
          opensDialog
          className={`${styles.chip} ${cite.live}`}
          title={t("reader.cite.open", { doc, section: source.section })}
        >
          {label}
        </SectionLinkTo>
      ) : (
        <cite className={styles.chip} title={t("source.note")}>
          {label}
        </cite>
      )}
      {available || !pdf ? null : (
        <a
          className={cite.pdf}
          href={pdf}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t(own ? "reader.cite.pdfLabelOwn" : "reader.cite.pdfLabel", { doc })}
        >
          {t("reader.cite.pdf")}
          <Icon name="external" size={12} />
        </a>
      )}
    </p>
  );
}
