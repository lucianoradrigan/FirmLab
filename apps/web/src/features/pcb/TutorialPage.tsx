import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { procedureTitle, screenIndex, stepperScreens, type Screen } from "@/domain/pcb/tutorial-library";
import { PCB_COURSE, tallyTicks, tutorialParts, tutorialsOf } from "@/domain/pcb/tutorials";
import { readerHref } from "@/features/theory/reader/reader-href";
import { CourseContext } from "@/features/theory/course-context";
import { courseIndexQuery, unitQuery } from "@/features/theory/data";
import { TheoryBlocks } from "@/features/theory/TheoryBlocks";
import theory from "@/features/theory/theory.module.css";
import { Icon } from "@/ui/Icon";
import { TUTORIAL_META } from "@/content/pcb-tutorials";
import { CALCULATORS } from "./calculators";
import { dynamicT } from "./i18n";
import { MyBoard } from "./MyBoard";
import { tutorialCard } from "./tutorial-data";
import { TOPIC_ICON, topicStyle } from "./topics";
import { togglePcbTick, usePcbTicks } from "./ticks-store";
import { TutorialVideo } from "./TutorialVideo";
import { visualTutorialQuery } from "./visual-tutorials";
import { VisualStep } from "./VisualStep";
import styles from "./tutorial.module.css";

/** Where a reference KiCad project lives in the repository. */
const kicadPath = (project: string) => `packs/courses/pcb-v12/kicad/${project}`;

/**
 * #/pcb/tutorials/:unitId?step=n: one of the handbook's guided KiCad tutorials as a stepper. One
 * screen at a time (the objective, each numbered step, the explanation, the design check), with a
 * progress bar, previous/next and "mark done". The text is the handbook's, in English; a tutorial
 * with illustrated steps (visual-tutorials.ts) shows those, and keeps the handbook's text below each.
 */
export function TutorialPage({ unitId }: { unitId: string }) {
  const { t } = useTranslation("pcb");
  const dt = dynamicT(t);
  const { data: index } = useSuspenseQuery(courseIndexQuery(PCB_COURSE));
  const { data: unit } = useSuspenseQuery(unitQuery(PCB_COURSE, unitId));
  const { data: visual } = useSuspenseQuery(visualTutorialQuery(TUTORIAL_META[unitId]?.visual));
  const ticks = usePcbTicks();
  const [search, setSearch] = useSearchParams();
  const tutorials = tutorialsOf(index);
  const at = tutorials.findIndex((x) => x.unit.id === unitId);
  const entry = tutorials[at];
  const card = entry ? tutorialCard(entry, unit) : null;
  const parts = tutorialParts(unit.blocks);
  const screens = stepperScreens(unitId, parts);
  const current = screenIndex(search.get("step"), screens.length);
  const screen = screens[current];
  const { done, total } = tallyTicks(card?.keys ?? [], ticks);
  const calcs = CALCULATORS.filter((c) => c.unit === unitId);
  const next = tutorials[at + 1];
  const titleOf = (id: string) => tutorials.find((x) => x.unit.id === id)?.short ?? id;
  const stepId = screen?.kind === "step" ? screen.key.slice(unitId.length + 1) : "";
  const illustrated = visual?.steps.steps[stepId];
  const go = (i: number) => setSearch(i === 0 ? {} : { step: String(i + 1) });

  // A new screen starts at its heading, for keyboard and screen-reader users too.
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus();
  }, [current]);

  const title = (s: Screen | undefined): string => {
    if (!s) return "";
    if (s.kind === "overview") return t("stepper.overview");
    if (s.kind === "step") return t("stepper.stepOf", { n: s.number, total: s.of });
    if (s.kind === "check") return t("stepper.check");
    return t("stepper.reading");
  };
  const isDone = screen && (screen.kind === "step" || screen.kind === "check") ? Boolean(ticks[screen.key]) : false;

  return (
    <CourseContext value={PCB_COURSE}>
      <article
        className={styles.stepperPage}
        aria-labelledby="tutorial-title"
        // Etapa 15.2: the tutorial wears its topic's colour (header badge and progress bar).
        style={card ? topicStyle(card.group) : undefined}
      >
        <header className={styles.stepperHead}>
          <p className={styles.kicker}>
            <Link to="/pcb">{t("home.kicker")}</Link> · {t(`kind.${entry?.kind ?? "tutorial"}`)} {entry?.n}
          </p>
          <h2 id="tutorial-title" lang="en">
            {entry?.short ?? unit.title}
          </h2>
          <ul className={styles.badges}>
            {card ? (
              <li className={styles.topicBadge}>
                <Link to={`/pcb/tutorials?group=${card.group}`}>
                  <Icon name={TOPIC_ICON[card.group]} size={14} /> {dt(`library.groups.${card.group}.title`)}
                </Link>
              </li>
            ) : null}
            {card?.level ? <li>{dt(`level.${card.level}`)}</li> : null}
            {card ? <li>{t("library.minutes", { count: card.minutes })}</li> : null}
            <li>{t("tutorial.progress", { done, total })}</li>
          </ul>
          <div
            className={styles.progressBar}
            role="progressbar"
            aria-label={t("stepper.progress")}
            aria-valuemin={1}
            aria-valuemax={screens.length}
            aria-valuenow={current + 1}
            aria-valuetext={t("stepper.screen", { n: current + 1, total: screens.length })}
          >
            <span style={{ inlineSize: `${((current + 1) / screens.length) * 100}%` }} />
          </div>
          <p className={styles.screenCount}>{t("stepper.screen", { n: current + 1, total: screens.length })}</p>
        </header>

        <section className={styles.screen} aria-labelledby="screen-title">
          <h3 id="screen-title" ref={heading} tabIndex={-1} className={styles.screenTitle}>
            {title(screen)}
            {screen?.kind === "step" ? (
              <small lang="en">{procedureTitle(parts, screen.list)}</small>
            ) : null}
          </h3>

          {screen?.kind === "overview" ? (
            <>
              {card?.video ? <TutorialVideo id={card.video} /> : null}
              {visual ? <p className={styles.muted}>{t("visual.note")}</p> : null}
              <div className={theory.article} lang="en">
                <TheoryBlocks blocks={screen.blocks} />
              </div>
              <div className={styles.links}>
                <h4>{t("stepper.links")}</h4>
                <ul>
                  <li>
                    <Icon name="book" size={14} /> <Link to={readerHref(PCB_COURSE, unitId, "web")}>{t("tutorial.inTheory")}</Link>
                  </li>
                  {card?.kicad.map((k) => (
                    <li key={k}>
                      <Icon name="board" size={14} />{" "}
                      {k === "devkitc-shield" ? <Link to="/pcb/reference">{t("stepper.reference")}</Link> : t("stepper.kicadFiles")}{" "}
                      <code dir="ltr">{kicadPath(k)}</code>
                    </li>
                  ))}
                  {calcs.map((c) => (
                    <li key={c.id}>
                      <Icon name="sliders" size={14} /> <Link to={`/pcb/calculators/${c.id}`}>{dt(`calc.${c.id}.title`)}</Link>
                    </li>
                  ))}
                </ul>
                {card?.after.length ? (
                  <p className={styles.after}>
                    {t("library.after")}{" "}
                    {card.after.map((a, i) => (
                      <span key={a}>
                        {i ? ", " : ""}
                        <Link to={`/pcb/tutorials/${a}`} lang="en">
                          {titleOf(a)}
                        </Link>
                      </span>
                    ))}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          {screen?.kind === "step" && visual && illustrated ? (
            <VisualStep
              key={stepId}
              tutorial={visual}
              step={illustrated}
              stepId={stepId}
              why={
                <div className={theory.article}>
                  <TheoryBlocks blocks={screen.item} />
                </div>
              }
            />
          ) : screen?.kind === "step" ? (
            <div className={theory.article} lang="en">
              <TheoryBlocks blocks={screen.lead} />
              {screen.more.length ? (
                <details className={styles.more}>
                  <summary>{t("stepper.more")}</summary>
                  <TheoryBlocks blocks={screen.more} />
                </details>
              ) : null}
            </div>
          ) : null}

          {screen?.kind === "reading" ? (
            <div className={theory.article} lang="en">
              <TheoryBlocks blocks={screen.blocks} />
            </div>
          ) : null}

          {screen?.kind === "check" ? (
            <div className={theory.article} lang="en">
              <TheoryBlocks blocks={[screen.block]} />
            </div>
          ) : null}
          {screen?.kind === "check" && visual ? <MyBoard tutorial={visual} /> : null}

          {screen?.kind === "step" || screen?.kind === "check" ? (
            <button
              type="button"
              className={styles.markDone}
              aria-pressed={isDone}
              onClick={() => togglePcbTick(screen.key)}
            >
              <Icon name="check" size={16} /> {isDone ? t("stepper.done") : t("stepper.markDone")}
            </button>
          ) : null}
        </section>

        <nav className={styles.stepNav} aria-label={t("stepper.nav")}>
          <button type="button" onClick={() => go(current - 1)} disabled={current === 0}>
            <Icon name="back" size={16} /> {t("tutorial.previous")}
          </button>
          {current < screens.length - 1 ? (
            <button type="button" className={styles.primary} onClick={() => go(current + 1)}>
              {t("tutorial.next")} <Icon name="arrow" size={16} />
            </button>
          ) : next ? (
            <Link to={`/pcb/tutorials/${next.unit.id}`} className={styles.primary}>
              <span>
                {t("stepper.nextTutorial")} <span lang="en">{next.short}</span>
              </span>
              <Icon name="arrow" size={16} />
            </Link>
          ) : (
            <Link to="/pcb" className={styles.primary}>
              {t("stepper.library")}
            </Link>
          )}
        </nav>
      </article>
    </CourseContext>
  );
}
