import { useTranslation } from "react-i18next";
import { OwnChip } from "@/features/own-chip/OwnChip";

// Lazy route module: a chip of the student's own (#/parts/chip, Línea P, P7.1).
export function Component() {
  const { t } = useTranslation("own-chip");
  return (
    <>
      <title>{t("title")}</title>
      <OwnChip />
    </>
  );
}
