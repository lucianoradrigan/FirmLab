import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useActiveBoard } from "@/platform/board-store";
import { Descent } from "../home/Descent";
import { FamilyChips } from "../home/FamilyChips";
import { Headline } from "../home/Headline";
import { ProgressPanel } from "../home/ProgressPanel";
import { useChipContent } from "../hooks/use-chip-content";
import { useChipCoverage } from "../hooks/use-chip-coverage";
import { useNumber } from "../hooks/use-format";
import { currentText } from "../logic/sensor-sheets";
import { descentKey, descentSource } from "../scenes/descent-source";
import { FactCard } from "../ui/FactCard";
import { GotchaCard } from "../ui/GotchaCard";
import { PageTitle } from "../ui/PageTitle";
import { Reveal } from "../ui/Reveal";
import cards from "../ui/cards.module.css";
import styles from "./page.module.css";

const TOP_GOTCHAS = 5;

/** #/datasheet: the chip at a glance, the descent, your progress, the families and what bites. */
export function ChipHome() {
  const { t } = useTranslation("chip");
  const chip = useChipContent();
  const { lessons, coverage, tally, ticks } = useChipCoverage(chip.blocks);
  const board = useActiveBoard();
  const source = descentSource(board, chip.about);
  const num = useNumber();
  // The power modes with a published figure, as a short list near the top: the full ladder lives on
  // the inside page, and the sensors' currents on their own page.
  const power = chip.power.filter((m) => m.currentMa !== undefined);
  return (
    <div className={styles.page}>
      <PageTitle page={t("pages.home", { chip: chip.about.name })} />
      <Headline about={chip.about} numbers={chip.headline} />
      <ul className={cards.facts}>
        {chip.facts.map((f) => (
          <FactCard key={f.id} fact={f} />
        ))}
      </ul>
      {power.length ? (
        <section className={styles.tight} aria-labelledby="chip-power">
          <h2 id="chip-power" className={styles.h2}>
            {t("homePower.title")}
          </h2>
          <p className={styles.lead}>{t("homePower.lead", { chip: chip.about.name })}</p>
          <ul className={cards.power}>
            {power.map((m) => (
              <li key={m.id}>
                <span>{m.name}</span>
                <b>{m.currentMa ? currentText(m.currentMa, (v) => num(v)) : ""}</b>
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            <Link to="/datasheet/inside?at=power">{t("homePower.more")}</Link> ·{" "}
            <Link to="/datasheet/sensors">{t("homePower.sensors")}</Link>
          </p>
        </section>
      ) : null}
      {source ? (
        <Descent
          // A new board (or chip) builds a new scene: one canvas, the old one disposed (Etapa 15.1).
          key={descentKey(board, chip.about.name)}
          chip={chip.about.name}
          source={source}
          blocks={chip.blocks}
          coverage={coverage}
          headline={chip.headline}
          pkgFacts={chip.about.package}
        />
      ) : null}
      <Reveal labelledBy="chip-progress">
        <h2 id="chip-progress" className={styles.h2}>
          {t("home.progress")}
        </h2>
        <ProgressPanel blocks={chip.blocks} lessons={lessons} ticks={ticks} tally={tally} />
      </Reveal>
      <Reveal labelledBy="chip-families">
        <h2 id="chip-families" className={styles.h2}>
          {t("home.families")}
        </h2>
        <FamilyChips blocks={chip.blocks} />
      </Reveal>
      <Reveal labelledBy="chip-gotchas">
        <h2 id="chip-gotchas" className={styles.h2}>
          {t("home.gotchas")}
        </h2>
        <div className={styles.cards}>
          {chip.gotchas.slice(0, TOP_GOTCHAS).map((g) => (
            <GotchaCard key={g.id} gotcha={g} />
          ))}
        </div>
      </Reveal>
    </div>
  );
}
