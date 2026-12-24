import type { Capabilities } from "@firmlab/sim-core/protocol";
import { diagnoseUart } from "@firmlab/sim-core/diagnosis";
import { formatName } from "@firmlab/sim-core/serial";
import { lazy, Suspense, useId, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { MONITOR_BAUDS, type SerialMonitor } from "@/domain/emulator/serial-monitor";
import { monitorFacts } from "@/domain/facts";
import { usePublishFacts } from "@/features/assistant/screen-context";
import { Diagnoses } from "@/features/diagnosis/Diagnoses";
import { Terminal } from "@/ui/terminal/Terminal";
import type { TerminalLog } from "@/ui/terminal/terminal-log";
import styles from "./Uart.module.css";

const UartPanel = lazy(() => import("./UartPanel").then((m) => ({ default: m.UartPanel })));

/**
 * Línea T, T3.3: the serial monitor of an emulated board, with its speed. `simple` (Colegio) keeps
 * the selector under «Más opciones» and leaves the line's panel out.
 */
export function SerialTerminal(props: {
  readonly log: TerminalLog;
  readonly title: string;
  readonly monitor: SerialMonitor;
  readonly capabilities: Capabilities | null;
  readonly onCommand: (line: string) => void;
  readonly simple?: boolean;
}) {
  const { t, i18n } = useTranslation("emulator");
  const { t: common } = useTranslation("common");
  const { monitor, capabilities, simple } = props;
  const state = useSyncExternalStore(monitor.subscribe, monitor.snapshot, monitor.snapshot);
  const id = useId();
  const [open, setOpen] = useState(false);
  const number = (n: number) => n.toLocaleString(i18n.language);
  const { baud } = state.monitor;
  const speeds = (MONITOR_BAUDS as readonly number[]).includes(baud) ? MONITOR_BAUDS : [...MONITOR_BAUDS, baud].sort((a, b) => a - b);
  // Before a run nobody has said it cannot tell.
  const found = useMemo(
    () => diagnoseUart({ names: [common("diagnosis.board"), common("diagnosis.monitor")], a: state.board, b: state.board ? state.monitor : null }),
    [state.board, state.monitor, common],
  );
  usePublishFacts(monitorFacts(state.board, state.monitor, state.mismatch));
  const unknown = capabilities !== null && !capabilities.uartConfig;
  const speed = (
    <label className={styles.speed} htmlFor={id}>
      <span>{t("uart.monitorSpeed")}</span>
      <select id={id} value={baud} disabled={unknown} onChange={(e) => monitor.choose({ baud: Number(e.target.value) })}>
        {speeds.map((b) => (
          <option key={b} value={b}>
            {b}
          </option>
        ))}
      </select>
      <span>baud</span>
    </label>
  );
  return (
    <div className={styles.monitor}>
      <Terminal log={props.log} title={props.title} baud={baud} onCommand={props.onCommand} />
      {simple ? null : speed}
      {unknown ? <p className={styles.note}>{t("uart.unknown")}</p> : null}
      <Diagnoses quiet list={found} />
      <div role="status">
        {state.mismatch && state.board ? (
          <div className={styles.warning}>
            <p>
              <strong>{t("uart.mismatch")}</strong>
            </p>
            <p>
              {t("uart.mismatchWhy", {
                board: `${number(state.board.baud)} (${formatName(state.board)})`,
                monitor: `${number(baud)} (${formatName(state.monitor)})`,
              })}
            </p>
          </div>
        ) : null}
      </div>
      {simple ? (
        <details>
          <summary>{t("uart.more")}</summary>
          {speed}
          <p className={styles.note}>{t("uart.simpleHelp")}</p>
        </details>
      ) : (
        <details onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>{t("uart.panel.title")}</summary>
          {open ? (
            <Suspense fallback={null}>
              <UartPanel monitor={monitor} />
            </Suspense>
          ) : null}
        </details>
      )}
    </div>
  );
}
