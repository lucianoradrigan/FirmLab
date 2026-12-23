import type { Seccion } from "@firmlab/pack-schema/nivel";
import { type ReactNode, useEffect } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router";
import colegioShot from "@/assets/portada/portada-colegio.webp";
import universidadShot from "@/assets/portada/portada-universidad.webp";
import { BRAND } from "@/config/brand";
import { videosFor } from "@/content/videos";
import { chooseSection, COLEGIO_PATH, UNIVERSIDAD_PATH } from "@/platform/section";
import { Icon } from "@/ui/Icon";
import { Diagram } from "./Diagram";
import styles from "./Portada.module.css";
import { VideoCard } from "./VideoCard";

const CARDS = [
  { section: "universidad", icon: "book", shot: universidadShot, to: UNIVERSIDAD_PATH },
  { section: "colegio", icon: "school", shot: colegioShot, to: COLEGIO_PATH },
] as const satisfies readonly { section: Seccion; icon: "book" | "school"; shot: string; to: string }[];

const HOW = ["open", "where", "offline"] as const;

/** What can be done: one tile each (Etapa 28.2). */
const CAN = [
  { key: "labs", icon: "steps" },
  { key: "projects", icon: "grid" },
  { key: "emulate", icon: "terminal" },
  { key: "schematic", icon: "wire" },
  { key: "bench", icon: "flask" },
  { key: "tutor", icon: "bulb" },
] as const;

/** The resources, with their size (docs/avance.md, «Cifras al cierre») and where each one opens. */
const RESOURCES = [
  { key: "boards", value: "6", to: "/boards", section: "universidad" },
  { key: "labs", value: "100", to: "/lessons/guided", section: "universidad" },
  { key: "parts", value: "25", to: "/parts", section: "universidad" },
  { key: "models", value: "18", to: "/sensors", section: "universidad" },
  { key: "protocols", value: "11", to: "/lessons/protocols", section: "universidad" },
  { key: "datasheet", value: "3D", to: "/datasheet", section: "universidad" },
  { key: "theory", value: "2", to: "/theory", section: "universidad" },
  { key: "pcb", value: "KiCad", to: "/pcb", section: "universidad" },
  { key: "colegio", value: "10", to: COLEGIO_PATH, section: "colegio" },
] as const satisfies readonly { key: string; value: string; to: string; section: Seccion }[];

/**
 * Etapa 28.1.3: the front page, the first thing anybody sees. Etapa 28.2 makes it explain the
 * platform: what FirmLab is, a diagram of what it does, what can be done, its resources, the videos
 * (on YouTube, or the copy bundled with the app offline), then its two sections side by side (the
 * choice is kept: next time the start page opens that section), how it runs, and the credits.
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
  // The page lives under a hash route: an in-page anchor would change the route, so scroll instead.
  const jump = (e: { preventDefault: () => void }, id: string) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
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
        <div className={styles.heroActions}>
          {CARDS.map((c) => (
            <button key={c.section} type="button" className={styles.enter} data-section={c.section} onClick={() => enter(c.section, c.to)}>
              <Icon name={c.icon} size={20} />
              {t(`portada.${c.section}.enter`)}
            </button>
          ))}
          {videos.length > 0 ? (
            <a className={styles.heroVideos} href="#portada-videos" onClick={(e) => jump(e, "portada-videos")}>
              <Icon name="play" size={18} />
              {t("portada.videos.jump")}
            </a>
          ) : null}
        </div>
      </header>

      <section aria-labelledby="portada-what" className={styles.block}>
        <h2 id="portada-what">{t("portada.diagram.title")}</h2>
        <p className={styles.intro}>{t("portada.diagram.intro")}</p>
        <Diagram />
      </section>

      <section aria-labelledby="portada-can" className={styles.block}>
        <h2 id="portada-can">{t("portada.can.title")}</h2>
        <ul className={styles.can}>
          {CAN.map((c) => (
            <li key={c.key}>
              <Icon name={c.icon} size={24} />
              <strong>{t(`portada.can.${c.key}.title`)}</strong>
              <span>{t(`portada.can.${c.key}.text`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="portada-resources" className={styles.block}>
        <h2 id="portada-resources">{t("portada.resources.title")}</h2>
        <p className={styles.intro}>{t("portada.resources.intro")}</p>
        <ul className={styles.resources}>
          {RESOURCES.map((r) => (
            <li key={r.key} data-section={r.section}>
              <Link to={r.to} onClick={() => chooseSection(r.section)}>
                <span className={styles.value}>{r.value}</span>
                <strong>{t(`portada.resources.${r.key}.title`)}</strong>
                <span>{t(`portada.resources.${r.key}.text`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {videos.length > 0 ? (
        <section aria-labelledby="portada-videos" className={styles.videos}>
          <h2 id="portada-videos">{t("portada.videos.title")}</h2>
          <p className={styles.intro}>{t("portada.videos.intro")}</p>
          <ul>
            {videos.map((v) => (
              <li key={v.id} id={`video-${v.id}`}>
                <VideoCard video={v} title={t(`portada.videos.items.${v.id}` as "portada.videos.title")} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="portada-sections" className={styles.cards}>
        <h2 id="portada-sections" className={styles.cardsTitle}>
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
