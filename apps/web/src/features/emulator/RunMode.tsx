import { lazy, type ReactNode, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { BOARD_ENGINE, IN_BROWSER, PYTHON_BOARDS } from "@/domain/emulator/pins";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import styles from "./emulator.module.css";

export type RunMode = "simulated" | "emulated";

interface RunModeSwitchProps {
  readonly board: string;
  readonly value: RunMode;
  readonly onChange: (mode: RunMode) => void;
}

/**
 * "Simulated" runs the lab's logic in the browser; "Emulated" compiles the real code and runs it in
 * QEMU or Renode on the runner. The label is always visible: a student must know which one it is.
 */
export function RunModeSwitch({ board, value, onChange }: RunModeSwitchProps) {
  const { t } = useTranslation("emulator");
  return (
    <div className={styles.mode}>
      <ChoiceGroup
        label={t("mode.label")}
        value={value}
        onChange={onChange}
        choices={[
          { key: "simulated", label: t("mode.simulated") },
          { key: "emulated", label: t("mode.emulated") },
        ]}
      />
      <p className={styles.modeHint}>
        {value === "simulated"
          ? t("mode.simulatedHint")
          : t(
              PYTHON_BOARDS.has(board)
                ? "mode.emulatedHintPython"
                : IN_BROWSER.has(board)
                  ? "mode.emulatedHintBrowser"
                  : "mode.emulatedHint",
              {
              engine: BOARD_ENGINE[board] ?? board,
            })}
      </p>
    </div>
  );
}

const Panel = lazy(() => import("./EmulatorPanel").then((m) => ({ default: m.EmulatorPanel })));

/** The emulator panel in its own chunk: most readers never open the emulated mode. */
export function LazyEmulatorPanel(props: Parameters<typeof Panel>[0]): ReactNode {
  const { t } = useTranslation("emulator");
  return (
    <Suspense fallback={<p role="status">{t("runner.checking")}</p>}>
      <Panel {...props} />
    </Suspense>
  );
}
