import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { IntegrationHome } from "@/features/integration/IntegrationHome";
import { ProjectEditor } from "@/features/integration/ProjectEditor";

// Lazy route module: multi-board projects (Labs → Integration) and one project's editor.
export function HomeComponent() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.integration")}</title>
      <IntegrationHome />
    </>
  );
}

export function ProjectComponent() {
  const { t } = useTranslation();
  const { projectId = "" } = useParams();
  return (
    <>
      <title>{t("titles.integration")}</title>
      <ProjectEditor key={projectId} projectId={projectId} />
    </>
  );
}
