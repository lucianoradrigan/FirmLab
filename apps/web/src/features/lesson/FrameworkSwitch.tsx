import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { chosen, type FrameworkChoice, frameworkChoices, isRunnerVariant } from "@/domain/framework";
import type { ResolvedLesson } from "@/domain/lesson";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import { settingsStore, useSettings } from "@/features/settings/settings-store";
import { useBoard } from "@/platform/use-board";
import { VARIANTS } from "@/platform/variant-registry";
import styles from "./FrameworkSwitch.module.css";

/**
 * Etapa 22: un lab, varios frameworks. Cuando el tema de la lección existe en otro framework en
 * esta placa (packs/firmware/variants.json), un selector lo ofrece junto a la lección, con lo que
 * cambia (nivel lógico, ADC, pines). La elección se recuerda por placa. Sin otra variante, o con
 * el framework de la propia lección elegido, la página queda como siempre.
 */
export function FrameworkSwitch({ lesson }: { lesson: ResolvedLesson }) {
  const board = useBoard();
  const { frameworks } = useSettings();
  const choices = frameworkChoices(VARIANTS, lesson.id, lesson.track, board);
  const current = chosen(choices, frameworks[board.id]);
  if (!current) return null;
  const pick = (c: FrameworkChoice) =>
    settingsStore.change("frameworks", { ...settingsStore.get().frameworks, [board.id]: c.framework });
  return (
    <FrameworkPicker
      choices={choices}
      current={current}
      onPick={pick}
      volts={board.logicVolts}
      boardId={board.id}
    />
  );
}

export function FrameworkPicker({
  choices,
  current,
  onPick,
  volts,
  boardId,
}: {
  choices: readonly FrameworkChoice[];
  current: FrameworkChoice;
  onPick: (c: FrameworkChoice) => void;
  volts?: number;
  boardId: string;
}) {
  const { t, i18n } = useTranslation("lesson");
  const [search] = useSearchParams();
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  const v = current.variant;
  return (
    <div className={styles.wrap}>
      <div className={styles.picker} role="group" aria-label={t("framework.label")}>
        <span className={styles.label}>{t("framework.label")}</span>
        {choices.map((c) => (
          <button key={c.framework} type="button" aria-pressed={c === current} onClick={() => onPick(c)}>
            <b>{t(`framework.names.${c.framework}`)}</b>
            <span>{c.native ? t("framework.this") : c.variant.lab}</span>
          </button>
        ))}
      </div>
      {current.native ? null : (
        <section className={styles.variant} aria-label={t("framework.title", { framework: t(`framework.names.${v.framework}`) })}>
          <h3>{t("framework.title", { framework: t(`framework.names.${v.framework}`) })}</h3>
          <ul className={styles.facts}>
            <li data-status={v.status}>{t(`framework.status.${v.status}`)}</li>
            {volts ? <li>{t("framework.logic", { volts: String(volts).replace(".", lang === "es" ? "," : ".") })}</li> : null}
            <li>
              <code>{v.toolchain}</code>
            </li>
          </ul>
          {v.notes ? <p className={styles.note}>{v.notes[lang]}</p> : null}
          {isRunnerVariant(v.lab) && v.lab ? (
            <>
              <p className={styles.hint}>{t(v.emulation === "none" ? "framework.buildOnly" : "framework.run")}</p>
              <LazyEmulatorPanel key={`${boardId}-${v.lab}`} board={boardId} lab={v.lab} />
            </>
          ) : v.lab ? (
            <p>
              <Link to={{ pathname: `/lessons/${v.lab}`, search: search.toString() }}>{t("framework.open", { id: v.lab })}</Link>
            </p>
          ) : null}
          <p className={styles.hint}>{t("framework.remembered")}</p>
        </section>
      )}
    </div>
  );
}
