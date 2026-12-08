import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { tutorialVideosQuery, videoUrl } from "./tutorial-videos";
import styles from "./tutorial.module.css";

/**
 * A tutorial's generated video: KiCad's own exports of each step, composed by `make
 * tutorial-videos`. Never autoplays; captions in English and Spanish, the reader's language first.
 */
export function TutorialVideo({ id }: { id: string }) {
  const { t, i18n } = useTranslation("pcb");
  const { data } = useQuery(tutorialVideosQuery);
  const video = data?.find((v) => v.id === id);
  if (!video) return null;
  const spanish = i18n.resolvedLanguage === "es";
  const { en, es } = video.captions;
  return (
    <figure className={styles.video}>
      <video controls preload="metadata" playsInline poster={videoUrl(video.poster)} aria-describedby={`${id}-caption`}>
        <source src={videoUrl(video.webm)} type="video/webm" />
        <source src={videoUrl(video.mp4)} type="video/mp4" />
        <track kind="captions" src={videoUrl(en)} srcLang="en" label={t("video.lang.en")} default={!spanish} />
        <track kind="captions" src={videoUrl(es)} srcLang="es" label={t("video.lang.es")} default={spanish} />
      </video>
      <figcaption id={`${id}-caption`} className={styles.videoCaption}>
        {t("video.caption", { seconds: Math.round(video.seconds) })}
      </figcaption>
    </figure>
  );
}
