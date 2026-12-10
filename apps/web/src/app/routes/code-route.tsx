import { Suspense } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { findTrack } from "@/content/tracks";
import { CodeReader, ReaderSkeleton } from "@/features/code/reader/CodeReader";
import { TrackBoard } from "@/features/board/TrackBoard";
import { codeEnvOf } from "@/features/code/queries";
import { useLabCode } from "@/features/code/use-lab-code";
import { LabSourceLink } from "@/features/lesson/LabSourceLink";
import { LessonTabs } from "@/features/lesson/LessonTabs";
import { VariantSwitch } from "@/features/lesson/VariantSwitch";
import { LessonStepper } from "@/features/navigation/LessonStepper";
import { TrackNav } from "@/features/navigation/TrackNav";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import styles from "./code-route.module.css";
import { useRouteLesson } from "./lesson-route";

// "/lessons/:lessonId/code": the code that runs on the board in this lesson, read with a guide.
// Lazy route module: the reader, the phrasebook and the C++ analyser load only when you come here.

function LabReader({ env, lessonHref }: { env: string; lessonHref: string }) {
  return <CodeReader lab={useLabCode(env)} lessonHref={lessonHref} />;
}

export function Component() {
  const { lesson, lessons, trackId, chooseVariant } = useRouteLesson();
  const env = codeEnvOf(lesson);
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const search = new URLSearchParams(params);
  if (lesson.variantKey) search.set("variant", lesson.variantKey);
  const lessonHref = `/lessons/${lesson.id}${search.size ? `?${search.toString()}` : ""}`;
  return (
    <TrackBoard track={trackId} lessonId={lesson.id}>
      <title>{t("titles.code", { id: lesson.id, title: lesson.title })}</title>
      {/* The same way around the labs as on the lab page, but every pad opens that lab's code. */}
      <TrackNav activeTrack={trackId} view="code" />
      <LessonStepper
        lessons={lessons}
        currentId={lesson.id}
        color={findTrack(trackId)?.color ?? "--copper"}
        view="code"
      />
      <div className={styles.bar}>
        <p className={styles.heading}>
          <span className={styles.id}>{lesson.id}</span> {lesson.heading}
        </p>
        <div className={styles.actions}>
          {lesson.variants ? (
            <VariantSwitch
              variants={lesson.variants}
              current={lesson.variantKey}
              onChange={chooseVariant}
            />
          ) : null}
          <LabSourceLink cmd={lesson.cmd} />
        </div>
      </div>
      <LessonTabs lesson={lesson} current="code" hideOnScroll />
      {env ? (
        <ErrorBoundary name={`code ${env}`} resetKey={env}>
          <Suspense fallback={<ReaderSkeleton />}>
            <LabReader key={env} env={env} lessonHref={lessonHref} />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <p className={styles.none}>
          {t("codeRoute.none")}
        </p>
      )}
    </TrackBoard>
  );
}
