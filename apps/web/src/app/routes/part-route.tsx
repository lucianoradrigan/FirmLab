import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { useModuleText } from "@/features/integration/module-text";
import { PartPage } from "@/features/parts/PartPage";
import { MODULES } from "@/platform/module-registry";

// Lazy route module: one part's page, #/parts/:partId (Etapa 23.3).
export function Component() {
  const { partId = "" } = useParams();
  const { t } = useTranslation();
  const text = useModuleText();
  const module = MODULES.get(partId);
  if (!module) return null;
  return (
    <>
      <title>{`${text.name(partId)} · ${t("titles.parts")}`}</title>
      <PartPage key={partId} module={module} />
    </>
  );
}
