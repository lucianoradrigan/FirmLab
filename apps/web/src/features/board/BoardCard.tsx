import { Trans, useTranslation } from "react-i18next";
import type { ResolvedLesson } from "@/domain/lesson";
import { runsEspLabsKit, runsLinux } from "@/domain/board";
import { useBoard } from "@/platform/use-board";
import { BoardPinout } from "./BoardPinout";
import styles from "./BoardCard.module.css";

const LEGEND = [
  ["--copper", "used"],
  ["--pad", "safe"],
  ["--danger", "avoid"],
  ["--power", "power"],
  ["--gnd", "ground"],
  ["--w-btn", "button"],
  ["--rfid", "rfid"],
] as const;

// The ESP32 kit's own roles (its button and RC522 wiring): other boards' lessons do not use them.
const KIT_ROLES = new Set<string>(["button", "rfid"]);

const BETWEEN = ["unplug", "rewire", "check", "flash"] as const;
// On a Linux board the program is stopped and the system shut down before the power is removed.
const BETWEEN_LINUX = ["stop", "poweroff", "rewire", "check", "boot"] as const;

/** The left column: live pinout, legend and the between-lessons routine. */
export function BoardCard({ lesson }: { lesson: ResolvedLesson | null }) {
  const { t } = useTranslation();
  // The esp-labs routine (esptool's "Writing at 0x…", the Mac's serial monitor) is DevKitC-only.
  const board = useBoard();
  const devkit = runsEspLabsKit(board);
  const linux = runsLinux(board);
  const legend = devkit ? LEGEND : LEGEND.filter(([, key]) => !KIT_ROLES.has(key));
  return (
    <section id="sec-board" tabIndex={-1} className={styles.card} aria-label={t("board.label")}>
      <BoardPinout
        pins={lesson?.pins ?? []}
        usb={Boolean(lesson?.usb || lesson?.preview)}
        boot={Boolean(lesson?.boot)}
      />
      <ul className={styles.legend} aria-label={t("board.legend.label")}>
        {legend.map(([color, key]) => (
          <li key={key}>
            <i style={{ background: `var(${color})` }} aria-hidden="true" />
            {t(`board.legend.${key}`)}
          </li>
        ))}
      </ul>
      <details className={styles.between} open>
        <summary>{t("board.between.title")}</summary>
        <ol>
          {devkit ? (
            <li>
              <Trans t={t} i18nKey="board.between.close" components={{ code: <code /> }} />
            </li>
          ) : null}
          {linux
            ? BETWEEN_LINUX.map((step) => (
                <li key={step}>
                  <Trans t={t} i18nKey={`board.between.linux.${step}`} components={{ code: <code /> }} />
                </li>
              ))
            : BETWEEN.map((step) => <li key={step}>{t(`board.between.${step}`)}</li>)}
        </ol>
        {devkit ? (
          <p>
            <Trans t={t} i18nKey="board.between.warning" components={{ code: <code /> }} />
          </p>
        ) : null}
      </details>
    </section>
  );
}
