import { useTranslation } from "react-i18next";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import { UartPanel } from "@/features/emulator/uart/UartPanel";
import { useSerialMonitor } from "@/features/emulator/uart/use-serial-monitor";
import styles from "./stm32.module.css";

/** What the sender sends while nobody reads: more than the STM32G474's 8 places. */
const START = { text: "temperatura=21.5 C", chip: "stm32g474", reads: false } as const;

/** Línea T, T6 (ST-27): the chip's receive FIFO in the line's panel, and STA-06 in Renode. */
export function UartRxPreview() {
  const { t } = useTranslation("labs-stm32");
  const monitor = useSerialMonitor(115200);
  return (
    <div className={styles.sim}>
      <h4>{t("uartRx.line")}</h4>
      <UartPanel monitor={monitor} start={START} />
      <h4>{t("uartRx.program")}</h4>
      <p className={styles.steps}>{t("uartRx.note")}</p>
      <LazyEmulatorPanel board="nucleo-g474re" lab="STA-06" />
    </div>
  );
}
