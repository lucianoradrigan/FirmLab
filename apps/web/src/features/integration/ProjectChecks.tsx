import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import { severityOf, type WiringWarning } from "@/domain/project-wiring";
import { RadriganSays } from "@/features/assistant/RadriganSays";
import { Icon } from "@/ui/Icon";
import styles from "./Integration.module.css";

/** The wiring checks, errors first, each one saying what to do about it. */
export function ProjectChecks(props: {
  readonly warnings: readonly WiringWarning[];
  readonly partName: (id: string) => string;
  /** The board a part is on, for its pin's label. */
  readonly partBoard: (id: string) => string;
  readonly boardOf: (id: string) => Board | undefined;
  /** Etapa 26.2: the one-click fix of a warning, when FirmLab has one. */
  readonly canFix?: (w: WiringWarning) => boolean;
  readonly onFix?: (w: WiringWarning) => void;
}) {
  const { t, i18n } = useTranslation("integration");
  const num = new Intl.NumberFormat(i18n.language);
  const v = (n: number) => num.format(n);
  const { warnings, partName, partBoard, boardOf } = props;
  const board = (id: string) => boardOf(id)?.display.short ?? id;
  const pin = (boardId: string, p: string) => {
    const label = boardOf(boardId)?.pinLabels[p];
    return label && label !== p ? `${label} (${p})` : p;
  };
  const say = (w: WiringWarning): string => {
    switch (w.kind) {
      case "unknownModule":
        return t("checks.unknownModule");
      case "partOffBoard":
        return t("checks.partOffBoard", { part: partName(w.part) });
      case "unwired":
        return t("checks.unwired", { part: partName(w.part), signal: w.signal });
      case "notAPin":
      case "avoidPin":
        return t(`checks.${w.kind}`, { part: partName(w.part), pin: pin(partBoard(w.part), w.pin) });
      case "wrongPin":
      case "unsure":
        return t(`checks.${w.kind}`, { part: partName(w.part), pin: pin(partBoard(w.part), w.pin), need: t(`needs.${w.need}`) });
      case "pinTaken":
        return t("checks.pinTaken", {
          pin: pin(w.board, w.pin),
          board: board(w.board),
          users: w.users.map((u) => (u.startsWith("link:") ? `#${Number(u.slice(5)) + 1}` : partName(u))).join(", "),
        });
      case "badAddress":
        return t("checks.badAddress", { part: partName(w.part), address: w.address.toString(16).toUpperCase() });
      case "addressClash":
        return t("checks.addressClash", { address: w.address.toString(16).toUpperCase(), board: board(w.board), users: w.parts.map(partName).join(", ") });
      case "overVoltage":
        return t("checks.overVoltage", { part: partName(w.part), volts: v(w.volts), logic: v(w.logic) });
      case "supplyLow":
        return t("checks.supplyLow", { part: partName(w.part), min: v(w.min), logic: v(w.logic) });
      case "supplyHigh":
        return t("checks.supplyHigh", { part: partName(w.part), max: v(w.max), logic: v(w.logic) });
      case "levelShift":
        return t("checks.levelShift", { n: w.link + 1, from: v(w.from), to: v(w.to) });
      case "pinPower":
      case "boardPower":
        return t(`checks.${w.kind}`, { part: partName(w.part) });
      case "stripCurrent":
        return t(w.fromBoard ? "checks.stripCurrentBoard" : "checks.stripCurrent", { part: partName(w.part), ma: w.ma, leds: w.leds });
      case "sourceVolts":
        return t(`checks.sourceVolts.${w.why}`, { part: partName(w.part), source: partName(w.source), from: v(w.from), to: v(w.to), min: v(w.min), max: v(w.max) });
      case "sourceAmps":
        return t("checks.sourceAmps", { source: partName(w.source), amps: v(w.amps), max: v(w.max) });
      case "fuse":
        return t("checks.fuse", { source: partName(w.source), amps: v(w.amps), fuse: v(w.fuse) });
      case "motorDuty":
        return t("checks.motorDuty", { part: partName(w.part), rated: v(w.rated), max: v(w.max), duty: w.duty });
      case "regulatorAlone":
        return t("checks.regulatorAlone", { part: partName(w.part) });
      case "logicLow":
        return t("checks.logicLow", { part: partName(w.part), need: v(w.need), logic: v(w.logic) });
      case "logicUnknown":
        return t("checks.logicUnknown", { board: board(w.board) });
      case "wireNotAPin":
        return t("checks.wireNotAPin", { n: w.link + 1, pin: w.pin, board: board(w.board) });
      case "csShared":
        return t("checks.csShared", { parts: w.parts.map(partName).join(", "), pin: pin(w.board, w.pin), board: board(w.board) });
      case "uartSame":
        return t("checks.uartSame", { n: w.link + 1, role: w.role.toUpperCase() });
      case "chipMissing":
        return t(`checks.chipMissing.${w.need}`, { part: partName(w.part), pin: w.pin });
      case "chipSupply":
        return t("checks.chipSupply", { part: partName(w.part), pin: w.pin, volts: v(w.volts), min: v(w.min), max: v(w.max) });
      case "chipLevel":
        return t("checks.chipLevel", { part: partName(w.part), logic: v(w.logic), max: v(w.max) });
      case "i2cNoPullups":
        return t("checks.i2cNoPullups", { board: board(w.board) });
    }
  };
  return (
    <section aria-labelledby="checks-title" className={styles.section}>
      <div className={styles.sectionHead}>
        <h3 id="checks-title">{t("checks.title")}</h3>
      </div>
      {warnings.length ? (
        // Etapa 13.10: the checks come from PhD Radrigan, in a friendly word before the list.
        <RadriganSays>
          <p>{t("checks.fromRadrigan", { count: warnings.length })}</p>
        </RadriganSays>
      ) : null}
      {warnings.length ? (
        <ul className={styles.checks} aria-live="polite">
          {warnings.map((w, i) => {
            const level = severityOf(w);
            return (
              <li key={`${w.kind}-${i}`} data-level={level}>
                <span className={styles.level}>
                  <Icon name={level === "check" ? "info" : "warning"} size={16} /> {t(`checks.severity.${level}`)}
                </span>
                <span>{say(w)}</span>
                {props.onFix && props.canFix?.(w) ? (
                  <button type="button" className={`${styles.secondary} ${styles.fixBtn}`} onClick={() => props.onFix?.(w)}>
                    {t("checks.fix")}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.ok}>
          <Icon name="check" size={16} /> {t("checks.none")}
        </p>
      )}
    </section>
  );
}
