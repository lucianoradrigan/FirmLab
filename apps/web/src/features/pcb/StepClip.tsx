import type { TutorialStep } from "@firmlab/pack-schema/tutorial-steps";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/use-locale";
import { tutorialVideosQuery, videoUrl } from "./tutorial-videos";
import styles from "./visual.module.css";

/** A short recording of KiCad doing the step (make tutorial-clips), when this build has it. It never plays by itself. */
export function StepClip({ id, clip }: { id: string; clip: NonNullable<TutorialStep["clip"]> }) {
  const { t } = useTranslation("pcb");
  const spanish = useLocale() === "es";
  const { data } = useQuery(tutorialVideosQuery);
  const video = data?.find((v) => v.id === `${id}-${clip.id}`);
  if (!video) return null;
  const { en, es } = video.captions;
  return (
    <details className={styles.fold}>
      <summary>{t("visual.clip", { seconds: Math.round(video.seconds) })}</summary>
      <div className={styles.foldBody}>
        <video controls preload="none" playsInline poster={videoUrl(video.poster)} aria-label={t("visual.clip", { seconds: Math.round(video.seconds) })}>
          <source src={videoUrl(video.webm)} type="video/webm" />
          <source src={videoUrl(video.mp4)} type="video/mp4" />
          <track kind="captions" src={videoUrl(en)} srcLang="en" label={t("video.lang.en")} default={!spanish} />
          <track kind="captions" src={videoUrl(es)} srcLang="es" label={t("video.lang.es")} default={spanish} />
        </video>
        <ol className={styles.script}>
          {clip.captions.map((c) => (
            <li key={c.at}>{c.text[spanish ? "es" : "en"]}</li>
          ))}
        </ol>
      </div>
    </details>
  );
}
