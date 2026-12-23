import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type Video, youtubeEmbed, youtubeWatch } from "@/content/videos";
import { Icon } from "@/ui/Icon";
import styles from "./Portada.module.css";

type Mode = "still" | "youtube" | "local";

/**
 * Etapa 28.2: one video of the front page. Until it is played it is only its still (from the app: no
 * request leaves the page). Play opens it on YouTube when there is a connection, with captions in the
 * page's language, and the copy bundled with the app when there is none or when asked: that one
 * always works offline.
 */
export function VideoCard({ video, title }: { readonly video: Video; readonly title: string }) {
  const { t, i18n } = useTranslation("home");
  const [mode, setMode] = useState<Mode>(video.youtube ? "still" : "local");
  const play = () => setMode(video.youtube && navigator.onLine ? "youtube" : "local");
  return (
    <figure className={styles.video}>
      <div className={styles.frame}>
        {mode === "still" ? (
          <button type="button" className={styles.still} onClick={play} aria-label={t("portada.videos.play", { title })}>
            <img src={video.poster} alt="" width={640} height={360} loading="lazy" decoding="async" />
            <span className={styles.playMark} aria-hidden="true">
              <Icon name="play" size={34} />
            </span>
          </button>
        ) : mode === "youtube" && video.youtube ? (
          <iframe
            src={youtubeEmbed(video.youtube, i18n.language)}
            title={title}
            width={640}
            height={360}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <video controls autoPlay={video.youtube !== undefined} preload="none" poster={video.poster} width={640} height={360}>
            <source src={video.src} type="video/mp4" />
            <track kind="captions" src={video.captions.src} srcLang={video.captions.lang} label={video.captions.label} default />
            {video.tracks.map((tr) => (
              <track key={tr.lang} kind="subtitles" src={tr.src} srcLang={tr.lang} label={tr.label} />
            ))}
          </video>
        )}
      </div>
      <figcaption>
        <span>{title}</span>
        {video.youtube ? (
          <span className={styles.videoLinks}>
            <a href={youtubeWatch(video.youtube)} target="_blank" rel="noreferrer">
              {t("portada.videos.youtube")}
              <Icon name="external" size={14} />
            </a>
            {mode !== "local" ? (
              <button type="button" className={styles.linkButton} onClick={() => setMode("local")}>
                {t("portada.videos.local")}
              </button>
            ) : null}
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
