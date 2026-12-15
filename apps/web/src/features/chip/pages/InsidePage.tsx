import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useChipContent } from "../hooks/use-chip-content";
import { ClockSection } from "../inside/ClockSection";
import { MemorySection } from "../inside/MemorySection";
import { PowerSection } from "../inside/PowerSection";
import { PageTitle } from "../ui/PageTitle";
import { Reveal } from "../ui/Reveal";
import styles from "./page.module.css";

const SECTIONS = ["memory", "clocks", "power"] as const;

/** #/datasheet/inside: where code and data live, what clocks what, and what sleep saves. */
export function InsidePage() {
  const { t } = useTranslation("chip");
  const chip = useChipContent();
  // ?at=power (the chip home's link): open on that section. The hash router owns location.hash.
  const at = useSearchParams()[0].get("at");
  useEffect(() => {
    if (at) document.getElementById(`inside-${at}`)?.scrollIntoView();
  }, [at]);
  const body = {
    memory: <MemorySection chip={chip.about.name} regions={chip.memory} />,
    clocks: <ClockSection nodes={chip.clocks.nodes} edges={chip.clocks.edges} />,
    power: <PowerSection modes={chip.power} />,
  };
  // Etapa 13.9: a section shows only when the chip's content has it (a Linux SoC lists none), and
  // its lead is the ESP32-S3's own text only for the ESP32-S3.
  const has = { memory: chip.memory.length > 0, clocks: chip.clocks.nodes.length > 0, power: chip.power.length > 0 };
  const shown = SECTIONS.filter((s) => has[s]);
  const generic = chip.about.book ? undefined : "generic";
  return (
    <div className={styles.page}>
      <PageTitle page={t("pages.inside")} />
      <header className={styles.hero}>
        <p className={styles.kicker}>{t("inside.kicker")}</p>
        <h1 className={styles.title}>{t("pages.inside")}</h1>
        <p className={styles.lead}>{t("inside.lead")}</p>
      </header>
      {shown.length ? null : <p className={styles.lead}>{t("inside.none", { chip: chip.about.name })}</p>}
      {shown.map((s) => (
        <Reveal key={s} labelledBy={`inside-${s}`}>
          <h2 id={`inside-${s}`} className={styles.h2}>
            {t(`inside.${s}.title`)}
          </h2>
          <p className={styles.lead}>{t(`inside.${s}.lead`, { context: generic })}</p>
          {body[s]}
        </Reveal>
      ))}
    </div>
  );
}
