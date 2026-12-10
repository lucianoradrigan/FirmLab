import { useSuspenseQueries } from "@tanstack/react-query";
import { trackLessonsQuery } from "@/content/queries";
import { TRACKS } from "@/content/tracks";
import { useLocale } from "@/i18n/use-locale";

export function useStudyLessons() {
  const locale = useLocale();
  const results = useSuspenseQueries({
    queries: TRACKS.map(({ id }) => trackLessonsQuery(id, locale)),
  });
  return new Map(results.flatMap(({ data }) => data.map((lesson) => [lesson.id, lesson] as const)));
}
