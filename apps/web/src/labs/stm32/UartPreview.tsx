import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LazyEmulatorPanel, type RunMode, RunModeSwitch } from "@/features/emulator/RunMode";
import { useBehavioralSim } from "@/platform/use-behavioral-sim";
import { Button, ButtonRow } from "@/ui/Button";
import { Switch } from "@/ui/Switch";
import { Terminal, useTerminalLog } from "@/ui/terminal/Terminal";
import type { WidgetProps } from "@/widgets/types";
import styles from "./stm32.module.css";
import { RING, uartFirmware, type UartState, used } from "./uart-firmware";

const BAUD = 115_200;
const SLOW_MS = 1;

interface Snapshot {
  readonly head: number;
  readonly tail: number;
  readonly used: number;
  readonly received: number;
  readonly echoed: number;
  readonly dropped: number;
  readonly errors: number;
}

const snapshot = (s: UartState): Snapshot => ({
  head: s.head,
  tail: s.tail,
  used: used(s),
  received: s.received,
  echoed: s.echoed,
  dropped: s.dropped,
  errors: s.errors,
});

const same = (a: Snapshot, b: Snapshot) =>
  (Object.keys(a) as (keyof Snapshot)[]).every((k) => a[k] === b[k]);

/**
 * ST-26 preview: type into the virtual COM port and watch the bytes go through the ring buffer.
 * Paste a long line, then slow the main loop down, and the dropped counter starts to climb.
 */
function SimulatedUart() {
  const { t } = useTranslation("labs-stm32");
  const term = useTerminalLog();
  const box = useRef<HTMLDivElement>(null);
  const [slow, setSlow] = useState(false);
  const [firmware, setFirmware] = useState(() => uartFirmware({ baud: BAUD, workMs: 0 }));
  const [view, setView] = useState<Snapshot | null>(null);
  // The echo arrives byte by byte: show it a line at a time, as a terminal would.
  const pending = useRef("");

  const sim = useBehavioralSim(
    firmware,
    box,
    (adapter) => {
      term.clear();
      pending.current = "";
      term.line(t("uart.boot", { baud: BAUD }), "info");
      term.line(t("uart.hint"), "plain");
      adapter.onSerial(({ text }) => {
        const lines = (pending.current + text).split(/\r?\n/);
        pending.current = lines.pop() ?? "";
        for (const line of lines) term.line(line, "plain");
        if (pending.current.length >= 64) {
          term.line(pending.current, "plain");
          pending.current = "";
        }
      });
    },
    (adapter) => {
      const next = snapshot(adapter.state());
      if (!view || !same(view, next)) setView(next);
    },
  );

  const send = (text: string) => sim.current?.writeSerial(text);

  function setSlowConsumer(next: boolean) {
    setSlow(next);
    setFirmware(uartFirmware({ baud: BAUD, workMs: next ? SLOW_MS : 0 }));
  }

  const s = view;
  return (
    <div ref={box} className={styles.sim}>
      <Terminal
        log={term}
        title={t("uart.title", { baud: BAUD })}
        onCommand={(line) => {
          term.line(line, "you");
          send(`${line}\r\n`);
        }}
      />
      <ButtonRow>
        <Button onClick={() => send(`${"0123456789".repeat(10)}\r\n`)}>{t("uart.paste", { count: 100 })}</Button>
        <Button onClick={() => send(`${"0123456789".repeat(40)}\r\n`)}>{t("uart.paste", { count: 400 })}</Button>
      </ButtonRow>
      <Switch
        label={t("uart.slow", { ms: SLOW_MS })}
        hint={t("uart.slowHint")}
        checked={slow}
        onChange={setSlowConsumer}
      />

      <figure className={styles.ringFig}>
        <div
          className={styles.ring}
          role="img"
          aria-label={t("uart.ring", { used: s?.used ?? 0, size: RING })}
        >
          {Array.from({ length: RING }, (_, i) => {
            const filled = s ? (i - s.tail + RING) % RING < s.used : false;
            return (
              <i
                key={i}
                data-filled={filled || undefined}
                data-head={s?.head === i || undefined}
                data-tail={s?.tail === i || undefined}
              />
            );
          })}
        </div>
        <figcaption>
          <dl className={styles.readouts}>
            {(
              [
                ["used", `${s?.used ?? 0} / ${RING - 1}`],
                ["received", s?.received ?? 0],
                ["echoed", s?.echoed ?? 0],
                ["dropped", s?.dropped ?? 0],
                ["errors", s?.errors ?? 0],
              ] as const
            ).map(([key, value]) => (
              <div key={key} data-alert={(key === "dropped" && Number(value) > 0) || undefined}>
                <dt>{t(`uart.count.${key}`)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.steps}>{t("uart.legend")}</p>
        </figcaption>
      </figure>
    </div>
  );
}

const BOARD = "nucleo-g474re";

/**
 * ST-26: simulated (the lab's logic in the browser, with its insides drawn) or emulated (the
 * handbook's C, compiled with ST's HAL and run in Renode: only what leaves the chip is visible).
 */
export function UartPreview(_: WidgetProps) {
  const { t } = useTranslation("labs-stm32");
  const [mode, setMode] = useState<RunMode>("simulated");
  return (
    <div className={styles.sim}>
      <RunModeSwitch board={BOARD} value={mode} onChange={setMode} />
      {mode === "simulated" ? (
        <SimulatedUart />
      ) : (
        <>
          <p className={styles.steps}>{t("uart.emulatedNote")}</p>
          <LazyEmulatorPanel board={BOARD} lab="ST-26" />
        </>
      )}
    </div>
  );
}
