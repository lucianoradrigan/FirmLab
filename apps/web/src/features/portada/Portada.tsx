import type { Seccion } from "@firmlab/pack-schema/nivel";
import { type ReactNode, useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import colegioShot from "@/assets/portada/portada-colegio.webp";
import universidadShot from "@/assets/portada/portada-universidad.webp";
import { BRAND } from "@/config/brand";
import { videosFor } from "@/content/videos";
import { chooseSection, COLEGIO_PATH, UNIVERSIDAD_PATH } from "@/platform/section";
import { Icon } from "@/ui/Icon";
import styles from "./Portada.module.css";

const CARDS = [
  { section: "universidad", icon: "book", shot: universidadShot, to: UNIVERSIDAD_PATH },
  { section: "colegio", icon: "school", shot: colegioShot, to: COLEGIO_PATH },
] as const satisfies readonly { section: Seccion; icon: "book" | "school"; shot: string; to: string }[];

const HOW = ["open", "where", "offline"] as const;

/**
 * Etapa 28.1.3: the front page, the first thing anybody sees. What FirmLab is in a sentence, its two
 * sections side by side (the choice is kept: next time the start page opens that section), how it
 * runs, the demo videos when there are any, and the licence and credits.
 */
export function Portada() {
  const { t, i18n } = useTranslation("home");
  const videos = videosFor(i18n.language);
  // «Para docentes» links to one video (/inicio?video=<id>): bring it into view.
  const [params] = useSearchParams();
  const asked = params.get("video");
  useEffect(() => {
    if (asked) document.getElementById(`video-${asked}`)?.scrollIntoView({ block: "center" });
  }, [asked]);
  const navigate = useNavigate();
  const enter = (section: Seccion, to: string) => {
    chooseSection(section);
    void navigate(to);
  };
  return (
    <div className={styles.portada}>
      <title>{t("portada.pageTitle", { brand: BRAND.name })}</title>
      <header className={styles.hero} aria-labelledby="portada-title">
        <h1 id="portada-title">{t("portada.title")}</h1>
        <p className={styles.lead}>{t("portada.lead")}</p>
      </header>

      <section aria-labelledby="portada-sections" className={styles.cards}>
        <h2 id="portada-sections" className="visually-hidden">
          {t("portada.sectionsLabel")}
        </h2>
        {CARDS.map((c) => (
          <article key={c.section} className={styles.card} data-section={c.section} aria-labelledby={`portada-${c.section}`}>
            <img
              className={styles.shot}
              src={c.shot}
              alt={t(`portada.${c.section}.alt`)}
              width={1200}
              height={720}
              loading="lazy"
              decoding="async"
            />
            <div className={styles.body}>
              <h3 id={`portada-${c.section}`} className={styles.name}>
                <Icon name={c.icon} size={26} />
                {t(`portada.${c.section}.title`)}
              </h3>
              <p className={styles.who}>{t(`portada.${c.section}.who`)}</p>
              <ul className={styles.list}>
                {(t(`portada.${c.section}.points`, { returnObjects: true }) as string[]).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <button type="button" className={styles.enter} onClick={() => enter(c.section, c.to)}>
                {t(`portada.${c.section}.enter`)}
                <Icon name="arrow" size={18} />
              </button>
            </div>
          </article>
        ))}
      </section>

      <section aria-labelledby="portada-how" className={styles.how}>
        <h2 id="portada-how">{t("portada.how.title")}</h2>
        <ol>
          {HOW.map((k) => (
            <li key={k}>
              <strong>{t(`portada.how.${k}.title`)}</strong> {t(`portada.how.${k}.text`)}
            </li>
          ))}
        </ol>
        <p>
          <a href={`${BRAND.repo}#${t("portada.how.installAnchor")}`} target="_blank" rel="noreferrer">
            {t("portada.how.install")}
          </a>
        </p>
      </section>

      {videos.length > 0 ? (
        <section aria-labelledby="portada-videos" className={styles.videos}>
          <h2 id="portada-videos">{t("portada.videos.title")}</h2>
          <ul>
            {videos.map((v) => (
              <li key={v.id} id={`video-${v.id}`}>
                <figure>
                  <video controls preload="none" poster={v.poster} width={640} height={360}>
                    <source src={v.src} type="video/mp4" />
                    <track kind="captions" src={v.captions.src} srcLang={v.captions.lang} label={v.captions.label} default />
                    {v.tracks.map((tr) => (
                      <track key={tr.lang} kind="subtitles" src={tr.src} srcLang={tr.lang} label={tr.label} />
                    ))}
                  </video>
                  <figcaption>{t(`portada.videos.items.${v.id}` as "portada.videos.title")}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <footer className={styles.foot}>
        <p>
          <Trans
            t={t}
            i18nKey="portada.foot"
            values={{ license: "MIT" }}
            components={{
              repo: <ExternalLink href={BRAND.repo} />,
              upstream: <ExternalLink href={BRAND.upstream.url} />,
            }}
          />
        </p>
      </footer>
    </div>
  );
}

/** Trans fills in the link text from the catalogue. */
function ExternalLink({ href, children }: { readonly href: string; readonly children?: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
