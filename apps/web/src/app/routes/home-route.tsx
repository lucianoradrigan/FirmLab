import type { QueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { trackLessonsQuery } from "@/content/queries";
import { tracksFor } from "@/content/tracks";
import { LabsHome } from "@/features/home/LabsHome";
import { LabsEntry } from "@/features/labs/LabsEntry";
import { Overview } from "@/features/home/Overview";
import { currentLocale } from "@/i18n/i18n";
import { activeBoard } from "@/platform/board-store";

// "/" is the platform overview, "/lessons" the Labs entry and "/lessons/guided" the labs map of the
// active board. All show its lessons (where you left off, the map), so they share the loader.
// The labs map: Every theme's content chunk is small, so the loader brings
// them all in before the page shows (no row fills in late).
export const homeLoader = (queryClient: QueryClient) => async () => {
  await Promise.all(
    tracksFor(activeBoard())
      .filter((t) => !t.planned)
      .map((t) => queryClient.query(trackLessonsQuery(t.id, currentLocale()))),
  );
  return null;
};

export function HomeRoute() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.home")}</title>
      <Overview />
    </>
  );
}

export function LabsRoute() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.labs")}</title>
      <LabsEntry />
    </>
  );
}

export function GuidedRoute() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.guided")}</title>
      <LabsHome />
    </>
  );
}
