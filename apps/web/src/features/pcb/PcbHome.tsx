import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { TUTORIAL_GROUPS, type TutorialGroup } from "@/content/pcb-tutorials";
import { resumeTutorial, topicHref, topicProgress } from "@/domain/pcb/library-view";
import { Icon, type IconName } from "@/ui/Icon";
import { GlbStage } from "./GlbStage";
import { dynamicT } from "./i18n";
import { referenceViews } from "./reference";
import { usePcbLast } from "./ticks-store";
import { TOPIC_ICON, topicStyle } from "./topics";
import { useTutorialItems } from "./use-tutorials";
import styles from "./pcb-home.module.css";

/** The tools, each in the colour of the topic it serves (tokens, Etapa 15.2). */
const TOOLS: readonly { to: string; key: string; icon: IconName; topic: TutorialGroup }[] = [
  { to: "/circuits", key: "circuits", icon: "module", topic: "basics" },
  { to: "/pcb/exercises", key: "exercises", icon: "flag", topic: "signal" },
  { to: "/pcb/faults", key: "faults", icon: "search", topic: "verification" },
  { to: "/pcb/calculators", key: "calculators", icon: "sliders", topic: "power" },
  { to: "/pcb/reference", key: "reference", icon: "board", topic: "projects" },
  { to: "/pcb/check", key: "check", icon: "check", topic: "verification" },
  { to: "/pcb/parts", key: "parts", icon: "chip", topic: "libraries" },
];

/** An independent port of KiCad to the browser (P8.9): only linked, never embedded; the course does not need it. */
const ONLINE_EDITOR = "https://designer.ziroeda.com/";
const ONLINE_MARKS = ["external", "internet", "unofficial"] as const;

/**
 * #/pcb (Etapa 15.2): what the section teaches beside the reference board in 3D, the route through
 * the six topics with the reader's progress (each station opens the library filtered by it), the
 * tutorial to pick up, and the tools. The library itself is its own page, #/pcb/tutorials.
 */
export function PcbHome() {
  const { t } = useTranslation("pcb");
  const dt = dynamicT(t);
  const items = useTutorialItems();
  const last = usePcbLast();
  const topics = topicProgress(items, TUTORIAL_GROUPS);
  const resume = resumeTutorial(items, last);
  const views = referenceViews("devkitc-shield");

  return (
    <div className={styles.page}>
      <header className={styles.hero} aria-labelledby="pcb-title">
        <div className={styles.heroText}>
          <p className={styles.kicker}>{t("home.kicker")}</p>
          <h2 id="pcb-title" className={styles.title}>
            {t("home.title")}
          </h2>
          <p className={styles.lead}>{t("home.lead")}</p>
          <p className={styles.heroLinks}>
            <Link to="/pcb/tutorials" className={styles.primary}>
              {t("home.allTutorials", { count: items.length })} <Icon name="arrow" size={16} />
            </Link>
            <Link to="/pcb/reference">{t("home.openReference")}</Link>
          </p>
        </div>
        {views.glb ? (
          <figure className={styles.heroModel}>
            <GlbStage
              src={views.glb}
              label={t("reference.alt3d")}
              picture={{ src: views.top, alt: dynamicT(t)("reference.alt.top") }}
              className={styles.heroStage}
            />
            <figcaption>{t("home.modelCaption")}</figcaption>
          </figure>
        ) : null}
      </header>

      {resume ? (
        <section className={styles.resume} aria-labelledby="pcb-resume" style={topicStyle(resume.group)}>
          <div>
            <h3 id="pcb-resume">{t("home.resume.title")}</h3>
            <p className={styles.resumeTitle} lang="en">
              {resume.short}
            </p>
            <p className={styles.muted}>
              <Icon name={TOPIC_ICON[resume.group]} size={14} /> {dt(`library.groups.${resume.group}.title`)} ·{" "}
              {t("tutorial.progress", { done: resume.done, total: resume.total })}
            </p>
            <span className={styles.bar} aria-hidden="true">
              <span style={{ inlineSize: `${(resume.done / resume.total) * 100}%` }} />
            </span>
          </div>
          <Link to={`/pcb/tutorials/${resume.id}`} className={styles.primary}>
            {t("home.resume.go")} <Icon name="arrow" size={16} />
          </Link>
        </section>
      ) : null}

      <section aria-labelledby="pcb-route" className={styles.routeSection}>
        <div className={styles.sectionHead}>
          <h3 id="pcb-route">{t("home.route.title")}</h3>
          <p className={styles.muted}>{t("home.route.text")}</p>
        </div>
        <ol className={styles.route}>
          {topics.map((topic, i) => (
            <li key={topic.group} className={styles.station} style={topicStyle(topic.group)}>
              <Link to={topicHref(topic.group)} className={styles.stationLink}>
                <Ring share={topic.share}>
                  <Icon name={TOPIC_ICON[topic.group]} size={22} />
                </Ring>
                <span className={styles.stationText}>
                  <span className={styles.stationStep}>{t("home.route.step", { n: i + 1 })}</span>
                  <span className={styles.stationName}>{dt(`library.groups.${topic.group}.title`)}</span>
                  <span className={styles.stationMeta}>
                    {t("home.route.tutorials", { count: topic.tutorials })} ·{" "}
                    {t("home.route.percent", { percent: Math.round(topic.share * 100) })}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="pcb-tools">
        <div className={styles.sectionHead}>
          <h3 id="pcb-tools">{t("home.tools")}</h3>
        </div>
        <ul className={styles.tools}>
          {TOOLS.map((tool) => (
            <li key={tool.key} style={topicStyle(tool.topic)}>
              <Link to={tool.to} className={styles.tool}>
                <span className={styles.toolIcon} aria-hidden="true">
                  <Icon name={tool.icon} size={28} stroke={1.6} />
                </span>
                <span className={styles.toolTitle}>{dt(`home.hub.${tool.key}.title`)}</span>
                <span className={styles.toolText}>{dt(`home.hub.${tool.key}.text`)}</span>
                <span className={styles.toolWhen}>{dt(`home.hub.${tool.key}.when`)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <aside aria-labelledby="pcb-online" className={styles.online}>
        <h3 id="pcb-online">{t("home.online.title")}</h3>
        <ul className={styles.marks}>
          {ONLINE_MARKS.map((mark) => (
            <li key={mark}>{t(`home.online.marks.${mark}`)}</li>
          ))}
        </ul>
        <p>{t("home.online.text")}</p>
        <p className={styles.muted}>{t("home.online.limits")}</p>
        <a href={ONLINE_EDITOR} target="_blank" rel="noopener noreferrer">
          {t("home.online.open")}
        </a>
      </aside>
    </div>
  );
}

/** A topic's share of steps ticked, as a ring around its icon. */
function Ring({ share, children }: { share: number; children: ReactNode }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className={styles.ring} style={{ "--share": share } as CSSProperties}>
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="30" r={r} className={styles.ringTrack} />
        <circle cx="30" cy="30" r={r} className={styles.ringFill} strokeDasharray={`${share * c} ${c}`} />
      </svg>
      <span className={styles.ringIcon}>{children}</span>
    </span>
  );
}
