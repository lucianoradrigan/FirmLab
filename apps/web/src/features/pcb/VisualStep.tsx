import type { TutorialStep } from "@firmlab/pack-schema/tutorial-steps";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocale } from "@/i18n/use-locale";
import { Icon } from "@/ui/Icon";
import { BoardViewer } from "./BoardViewer";
import { StepClip } from "./StepClip";
import { StepPicture } from "./StepPicture";
import { spanishUi, viewUrl, type VisualTutorial } from "./visual-tutorials";
import styles from "./visual.module.css";

function MenuPath({ names, lang }: { names: readonly string[]; lang: "en" | "es" }) {
  return (
    <span lang={lang}>
      {names.map((n, i) => (
        <Fragment key={i}>
          {i ? <span aria-hidden="true"> › </span> : null}
          <b>{lang === "es" ? spanishUi(n) : n}</b>
        </Fragment>
      ))}
    </span>
  );
}

/**
 * One step of a visual tutorial: what to do, how it looks before and after, what must be seen and
 * the usual mistake, the project as the step leaves it, and the handbook's whole text (`why`).
 */
export function VisualStep({ tutorial, step, stepId, why }: { tutorial: VisualTutorial; step: TutorialStep; stepId: string; why: ReactNode }) {
  const { t } = useTranslation("pcb");
  const lang = useLocale() === "es" ? "es" : "en";
  const { id, steps, views } = tutorial;
  const pictures = views.steps[stepId];
  const state = views.states[step.state];
  return (
    <div className={styles.step}>
      <p className={styles.do}>{step.do[lang]}</p>
      {step.path || step.keys ? (
        <dl className={styles.where}>
          {step.path ? (
            <>
              <dt>{t("visual.pathEn")}</dt>
              <dd>
                <MenuPath names={step.path} lang="en" />
              </dd>
              <dt>{t("visual.pathEs")}</dt>
              <dd>
                <MenuPath names={step.path} lang="es" />
              </dd>
            </>
          ) : null}
          {step.keys ? (
            <>
              <dt>{t("visual.keys", { count: step.keys.length })}</dt>
              <dd>
                {step.keys.map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </dd>
            </>
          ) : null}
        </dl>
      ) : null}

      {pictures ? <StepPicture id={id} picture={step.picture} views={pictures.picture} /> : null}
      {step.also && pictures?.also ? <StepPicture id={id} picture={step.also} views={pictures.also} /> : null}

      <div className={styles.outcome}>
        <section className={styles.see}>
          <h4>
            <Icon name="check" size={16} stroke={2.2} /> {t("visual.see")}
          </h4>
          <p>{step.see[lang]}</p>
        </section>
        <section className={styles.mistake}>
          <h4>
            <Icon name="warning" size={16} stroke={2.2} /> {t("visual.mistake")}
          </h4>
          <p>{step.mistake[lang]}</p>
        </section>
      </div>

      {step.clip ? <StepClip id={id} clip={step.clip} /> : null}

      {state ? (
        <section className={styles.project} aria-label={t("visual.project")}>
          <p>
            <a href={viewUrl(id, state.zip)} download={`${id}-${state.zip}`}>
              <Icon name="board" size={16} /> {t("visual.open", { size: Math.max(1, Math.round(state.bytes / 1024)) })}
            </a>
            <span className={styles.note}>
              {steps.states[step.state]?.text[lang]}
              {state.erc === undefined ? null : (
                <> · {state.drc === undefined ? t("visual.checkedErc", { kicad: views.kicad, erc: state.erc }) : t("visual.checked", { kicad: views.kicad, erc: state.erc, drc: state.drc })}</>
              )}
              {state.unrouted ? <> · {t("visual.unrouted", { count: state.unrouted })}</> : null}
            </span>
          </p>
          {step.look ? <BoardViewer key={stepId} zip={viewUrl(id, state.zip)} file={step.look.file} net={step.look.net} /> : null}
        </section>
      ) : null}

      <details className={styles.fold}>
        <summary>{t("visual.why")}</summary>
        <div className={styles.foldBody} lang="en">
          {why}
        </div>
      </details>
    </div>
  );
}
