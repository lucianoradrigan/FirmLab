import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { lessonState } from "@/domain/progress";
import { lessonKit } from "@/content/kit";
import { DURATIONS, PRIOR_LABS, lessonModes, moduleFor } from "@/content/study";
import type { ResolvedLesson } from "@/domain/lesson";
import { goToSection } from "@/lib/active-section";
import { useLocaleInfo } from "@/i18n/use-locale";
import { useBoard } from "@/platform/use-board";
import styles from "./Study.module.css";

const EQUIPMENT = {
  "02": "ledCircuit",
  "UNO-03": "ledCircuit",
  "ST-21": "scope",
  "ST-24": "scope",
  "ST-25": "bme688",
  "RPI-23": "tmp102",
  "RPI-28": "aiHat",
  "RPI-GW": "can",
} as const;

export function LessonPreparation({ lesson }: { lesson: ResolvedLesson }) {
  const { t } = useTranslation(["common", "home"]);
  const { tag } = useLocaleInfo();
  const board = useBoard();
  const kit = lessonKit(lesson.id);
  const module = moduleFor(lesson.id);
  const duration = DURATIONS[lesson.id];
  const before = PRIOR_LABS[lesson.id];
  const equipment = EQUIPMENT[lesson.id as keyof typeof EQUIPMENT];
  const either = new Intl.ListFormat(tag, { type: "disjunction" });
  const kitNames = (ids: NonNullable<typeof kit.optional>) => ids.map((id) => t(`home:kit.items.${id}`));
  const modes = lessonModes(lesson);
  const validation = lessonState({ ...lesson, kind: "lesson" }, {});

  return (
    <section id="sec-preparation" tabIndex={-1} className={styles.prep} aria-labelledby="lesson-preparation">
      <h3 id="lesson-preparation">{t("study.prepare")}</h3>
      <dl>
        <div>
          <dt>{t("study.prerequisites")}</dt>
          <dd>
            {module ? (
              <>
                <b>{t(`study.levels.${module.level}`)}</b>
                <div>{t(`study.modules.${module.id}.before`)}</div>
              </>
            ) : null}
            {before ? (
              <ul>
                {before.map((id) => <li key={id}><Link to={`/lessons/${id}`}>{id}</Link></li>)}
              </ul>
            ) : null}
          </dd>
        </div>
        <div>
          <dt>{t("study.duration")}</dt>
          <dd>{duration ? t("study.minutes", { low: duration[0], high: duration[1] }) : t("study.durationPending")}</dd>
        </div>
        <div>
          <dt>{t("study.availableModes")}</dt>
          <dd>
            {modes.map((mode) => t(`study.modes.${mode}`)).join(" · ")}
            {lesson.browserLimit ? <p>{t(`study.limits.${lesson.browserLimit}`)}</p> : null}
            {lesson.preview ? (
              <div><button type="button" onClick={() => goToSection("sec-preview")}>{t("study.openPreview")}</button></div>
            ) : null}
          </dd>
        </div>
        <div>
          <dt>{t("study.validation")}</dt>
          <dd>{t(`states.${validation}.label`)}</dd>
        </div>
        <div>
          <dt>{t("study.materials")}</dt>
          <dd>
            {board.display.short}
            {kit.need.map((choices) => <div key={choices.join("/")}>{either.format(kitNames(choices))}</div>)}
            {equipment ? <div>{t(`study.equipment.${equipment}`)}</div> : null}
            {kit.optional?.length ? <div>{t("study.optional", { parts: kitNames(kit.optional).join(", ") })}</div> : null}
            {lesson.wiring ? (
              <div><button type="button" onClick={() => goToSection("sec-wiring")}>{t("study.openWiring")}</button></div>
            ) : null}
          </dd>
        </div>
      </dl>
    </section>
  );
}
