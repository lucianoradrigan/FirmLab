import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { canGoNext, checkPasses, guidedSteps, hintsShown, isAutomatic, isFullyGuided, resumeAt } from "@/domain/guided";
import { type ResolvedLesson, stepKey } from "@/domain/lesson";
import { stepsTicked } from "@/domain/progress";
import { avatarMoments } from "@/features/assistant/avatar-moments";
import { DrSieteAvatar } from "@/features/assistant/DrSieteAvatar";
import { RadriganReaction } from "@/features/assistant/RadriganReaction";
import { usePublishedScreen, usePublishScreen } from "@/features/assistant/screen-context";
import { progress, useTicks } from "@/features/progress/progress-store";
import { useStore } from "@/lib/storage";
import { usePinModel } from "@/features/sensors/pinned-model";
import { Icon } from "@/ui/Icon";
import { RichText } from "@/ui/RichText";
import { guidedAt, setGuidedAt } from "./guided-store";
import styles from "./GuidedSteps.module.css";
import { describeStep } from "./step-context";

/**
 * A lab, one step at a time (Etapa 13.5): what you will achieve, what to do, what you should see,
 * how it is checked, hints one by one, and why it works. "Next" opens when the step's check passes
 * (the emulator's serial output) or when you mark it done; each step's mark is saved.
 */
export function GuidedSteps({ lesson }: { lesson: ResolvedLesson }) {
  const { t } = useTranslation("lesson");
  const ticks = useTicks();
  const at = useStore(guidedAt);
  const screen = usePublishedScreen();
  const steps = guidedSteps(lesson);
  const where = `${lesson.id}${lesson.variantKey ? `.${lesson.variantKey}` : ""}`;
  const done = (i: number) => Boolean(ticks[stepKey(lesson, i)]);
  // Where to resume is decided once, when the lab opens: ticking a step must not move the view.
  const [resume] = useState(() => resumeAt(steps.length, done));
  const index = Math.min(at[where] ?? resume, Math.max(steps.length - 1, 0));
  const [asked, setAsked] = useState<Readonly<Record<string, number>>>({});
  const step = steps[index];
  const key = stepKey(lesson, index);
  const passed = step ? checkPasses(step.check, screen) : false;
  const ticked = done(index);

  // An automatic check that passes marks the step done, as a tick would.
  useEffect(() => {
    if (passed && !ticked) progress.setTick(key, true);
  }, [passed, ticked, key]);

  // PhD Radrigan is pleased when the step on screen becomes done (Etapa 13.10), not when a lab
  // opens on a step done before.
  const doneNow = passed || ticked;
  const seen = useRef({ key, done: doneNow });
  useEffect(() => {
    if (seen.current.key === key && !seen.current.done && doneNow) avatarMoments.play("happy");
    seen.current = { key, done: doneNow };
  }, [key, doneNow]);

  usePublishScreen("step", step ? describeStep(lesson.id, step, index, steps.length, passed || ticked) : "");
  // Etapa 17.4: a step that runs on a sensor model fixes it in the sensor panels while it is on screen.
  usePinModel(step?.sensorModel);

  if (!step) return null;
  const count = stepsTicked(lesson, ticks);
  const complete = steps.length > 0 && count === steps.length;
  const go = (i: number) => setGuidedAt(where, Math.max(0, Math.min(i, steps.length - 1)));
  const hints = hintsShown(step, asked[step.id] ?? 0);
  const moreHints = hints.length < step.hints.length;
  const last = index === steps.length - 1;
  const full = isFullyGuided(lesson);

  return (
    <div className={styles.guided}>
      <div className={styles.progressRow}>
        <p className={styles.position}>{t("guided.position", { index: index + 1, count: steps.length })}</p>
        <progress
          className={styles.progress}
          max={steps.length}
          value={count}
          aria-label={t("guided.progress", { ticked: count, count: steps.length })}
        />
        <ol className={styles.dots} aria-label={t("guided.jump")}>
          {steps.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                className={styles.dot}
                data-done={done(i) || undefined}
                aria-current={i === index ? "step" : undefined}
                aria-label={t("guided.goTo", { index: i + 1 })}
                onClick={() => go(i)}
              >
                {done(i) ? <Icon name="check" size={14} /> : i + 1}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <section className={styles.card} aria-labelledby={`step-${key}`} data-passed={passed || ticked || undefined}>
        <h3 id={`step-${key}`} className={styles.goal}>
          {step.goal ? <RichText text={step.goal} /> : t("guided.stepTitle", { index: index + 1 })}
        </h3>
        <dl className={styles.facts}>
          <div>
            <dt>{t("guided.do")}</dt>
            <dd>
              <RichText text={step.do} />
            </dd>
          </div>
          {step.expect ? (
            <div>
              <dt>{t("guided.expect")}</dt>
              <dd>
                <RichText text={step.expect} />
              </dd>
            </div>
          ) : null}
        </dl>
        {step.diff ? (
          <figure className={styles.diff}>
            <figcaption>{t("guided.diff")}</figcaption>
            <pre>
              <code>
                {step.diff.split("\n").map((line, i) => (
                  <span key={i} data-change={line.startsWith("+") ? "add" : line.startsWith("-") ? "remove" : undefined}>
                    {line}
                    {"\n"}
                  </span>
                ))}
              </code>
            </pre>
          </figure>
        ) : null}

        <div className={styles.check} role="status">
          {isAutomatic(step.check) ? (
            passed || ticked ? (
              <p data-state="pass">
                <Icon name="check" size={16} /> {t(step.check.kind === "state" ? "guided.statePassed" : "guided.autoPassed")}
              </p>
            ) : (
              <p data-state="wait">
                {step.check.kind === "state"
                  ? t("guided.stateWaiting")
                  : step.check.timing && screen.timing !== step.check.timing
                    ? t("guided.autoWaitingReal")
                    : t("guided.autoWaiting")}
              </p>
            )
          ) : null}
          <label className={styles.tick}>
            <input type="checkbox" checked={ticked} onChange={(e) => progress.setTick(key, e.target.checked)} />
            <span>{isAutomatic(step.check) ? t("guided.markAnyway") : t("guided.mark")}</span>
          </label>
        </div>
        <RadriganReaction />

        {step.hints.length ? (
          <div className={styles.hints}>
            {hints.length ? (
              <div className={styles.bubble}>
                <DrSieteAvatar state="idle" size={60} />
                <div>
                  <p className={styles.who}>{t("guided.hintFrom")}</p>
                  <ol>
                    {hints.map((h, i) => (
                      <li key={i}>
                        <RichText text={h} />
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            ) : null}
            {moreHints ? (
              <button
                type="button"
                className={styles.quiet}
                onClick={() => setAsked({ ...asked, [step.id]: hints.length + 1 })}
              >
                {hints.length ? t("guided.moreHint") : t("guided.hint")}
              </button>
            ) : null}
          </div>
        ) : null}

        {step.why ? (
          <details className={styles.why}>
            <summary>{t("guided.why")}</summary>
            <p>
              <RichText text={step.why} />
            </p>
            {step.link ? (
              <p>
                <Link to={step.link.to}>
                  <RichText text={step.link.label} />
                </Link>
              </p>
            ) : null}
          </details>
        ) : null}
      </section>

      <div className={styles.nav}>
        <button type="button" className={styles.quiet} disabled={index === 0} onClick={() => go(index - 1)}>
          <Icon name="back" size={16} /> {t("guided.previous")}
        </button>
        {last ? null : (
          <button
            type="button"
            className={styles.next}
            disabled={!canGoNext(passed, ticked)}
            onClick={() => go(index + 1)}
          >
            {t("guided.next")} <Icon name="arrow" size={16} />
          </button>
        )}
      </div>
      {!canGoNext(passed, ticked) && !last ? <p className={styles.gate}>{t("guided.gate")}</p> : null}
      <p className={styles.status} role="status" data-complete={complete || undefined}>
        {complete ? t("steps.complete") : t("steps.status", { ticked: count, count: steps.length })}
      </p>
      {!full ? <p className={styles.adapted}>{t("guided.adapted")}</p> : null}
      {lesson.note ? (
        <p className={styles.note}>
          <RichText text={lesson.note} />
        </p>
      ) : null}
    </div>
  );
}
