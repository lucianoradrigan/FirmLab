import { useTranslation } from "react-i18next";
import { data, type LoaderFunctionArgs, useLoaderData, useSearchParams } from "react-router";
import { COURSE_IDS, courseIndexQuery, hasCourse, hasUnit, unitQuery } from "@/features/theory/data";
import { TheoryHome } from "@/features/theory/TheoryHome";
import { bookQuery } from "@/features/theory/reader/book-files";
import { TheoryReader } from "@/features/theory/reader/TheoryReader";
import { queryClient } from "../query-client";
import type { RouteErrorReason } from "../route-errors";

// Lazy route module: the course handbooks (#/theory, #/theory/:book, #/theory/:book/:chapter).
// Loaders fill the cache first, so a page renders whole; KaTeX and the reader load only here, and
// PDF.js only when the Book view opens. ?view=book|web picks the view, ?at= a place in the text.

const notFound = (id: string) => data({ reason: "noTheory", id } satisfies RouteErrorReason, { status: 404 });

export async function homeLoader() {
  await Promise.all(COURSE_IDS.map((c) => queryClient.ensureQueryData(courseIndexQuery(c))));
  return null;
}

export async function courseLoader({ params }: LoaderFunctionArgs) {
  const course = params.courseId ?? "";
  if (!hasCourse(course)) throw notFound(course);
  await Promise.all([queryClient.ensureQueryData(courseIndexQuery(course)), queryClient.prefetchQuery(bookQuery(course))]);
  return { course };
}

export async function unitLoader({ params }: LoaderFunctionArgs) {
  const course = params.courseId ?? "";
  const unit = params.unitId ?? "";
  if (!hasCourse(course) || !hasUnit(course, unit)) throw notFound(`${course}/${unit}`);
  await Promise.all([
    queryClient.ensureQueryData(courseIndexQuery(course)),
    queryClient.ensureQueryData(unitQuery(course, unit)),
    queryClient.prefetchQuery(bookQuery(course)),
  ]);
  return { course, unit };
}

export function HomeComponent() {
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.theory")}</title>
      <TheoryHome />
    </>
  );
}

export function CourseComponent() {
  const { course } = useLoaderData<typeof courseLoader>();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.theory")}</title>
      <TheoryReader course={course} unitId={null} at={null} asked={params.get("view")} />
    </>
  );
}

export function UnitComponent() {
  const { course, unit } = useLoaderData<typeof unitLoader>();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  return (
    <>
      <title>{t("titles.theory")}</title>
      <TheoryReader course={course} unitId={unit} at={params.get("at")} asked={params.get("view")} />
    </>
  );
}
