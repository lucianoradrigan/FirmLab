import { useTranslation } from "react-i18next";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import type { WidgetProps } from "@/widgets/types";
import styles from "./stm32.module.css";

const BOARD = "nucleo-g474re";

/**
 * ST-22 and ST-25 (Etapa 11.3): only emulated. The handbook's C compiled with ST's HAL and run in
 * Renode; the lab's results are globals, which the monitor shows as a debugger watch would.
 */
export function EmulatedPreview({ lesson }: WidgetProps) {
  const { t } = useTranslation("labs-stm32");
  return (
    <div className={styles.sim}>
      <p className={styles.steps}>{t("emulated.note")}</p>
      <LazyEmulatorPanel board={BOARD} lab={lesson.id} />
    </div>
  );
}
