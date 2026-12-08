import type { PinState } from "@embedded-ia/sim-core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { brightness } from "@/domain/emulator/pins";
import { LazyEmulatorPanel, type RunMode, RunModeSwitch } from "@/features/emulator/RunMode";
import { useFrameLoop } from "@/lib/animation";
import { Button, ButtonRow } from "@/ui/Button";
import { Terminal, useTerminalLog } from "@/ui/terminal/Terminal";
import type { WidgetProps } from "@/widgets/types";
import styles from "./intro.module.css";
import { LedBreadboard } from "./LedBreadboard";
import { duty, handleCommand, helpLines, initialLed, type LedState } from "./led-firmware";

const QUICK = ["fade", "blink 200", "sos", "level 30", "on", "off", "help"] as const;

const BOARD = "esp32-s3-devkitc1";
const LED_PIN = "4";

/**
 * Lesson 02 preview: the breadboard LED, driven either by the firmware's logic rewritten in TS
 * (simulated) or by the real firmware compiled by the runner and run in QEMU (emulated).
 */
export function LedPreview(_: WidgetProps) {
  const [mode, setMode] = useState<RunMode>("simulated");
  return (
    <div className={styles.sim}>
      <RunModeSwitch board={BOARD} value={mode} onChange={setMode} />
      {mode === "simulated" ? <SimulatedLed /> : <EmulatedLed />}
    </div>
  );
}

/** The LED follows GPIO 4 as QEMU reports it: the LEDC duty the firmware wrote. */
function EmulatedLed() {
  const { t } = useTranslation("labs-intro");
  const body = useRef<SVGPathElement>(null);
  const glow = useRef<SVGCircleElement>(null);
  const dutyText = useRef<SVGTextElement>(null);

  const show = (state: PinState | null) => {
    const k = state ? brightness(state) : 0;
    body.current?.setAttribute("opacity", (0.25 + 0.75 * k).toFixed(3));
    glow.current?.setAttribute("opacity", (0.45 * k).toFixed(3));
    if (dutyText.current) dutyText.current.textContent = t("led.duty", { duty: Math.round(k * 255) });
  };

  return (
    <>
      <LedBreadboard body={body} glow={glow} dutyText={dutyText} />
      <LazyEmulatorPanel
        board={BOARD}
        lab="02-led"
        onSession={(adapter) => {
          show(null);
          adapter.onPin(({ pin, state }) => {
            if (pin === LED_PIN) show(state);
          });
        }}
      />
    </>
  );
}

function SimulatedLed() {
  const { t } = useTranslation("labs-intro");
  const term = useTerminalLog();
  // Read by the frame loop and changed by commands; nothing renders from it, so a ref.
  const led = useRef<LedState | null>(null);
  const body = useRef<SVGPathElement>(null);
  const glow = useRef<SVGCircleElement>(null);
  const dutyText = useRef<SVGTextElement>(null);

  useEffect(() => {
    const state = initialLed(performance.now());
    led.current = state;
    term.line("[I][main.cpp:146] setup(): LED on GPIO 4 ready.", "info");
    term.line("[I][main.cpp:51] setMode(): mode -> fade", "info");
    helpLines(state).forEach(([text, tone]) => term.line(text, tone));
    return () => term.clear();
  }, [term]);

  function run(raw: string) {
    if (!raw.trim() || !led.current) return;
    term.line(raw.trim().toLowerCase(), "you");
    const next = handleCommand(led.current, raw, performance.now());
    led.current = next.state;
    next.lines.forEach(([text, tone]) => term.line(text, tone));
  }

  useFrameLoop(body, ({ now }) => {
    const state = led.current;
    if (!state) return;
    const d = duty(state, now - state.since);
    const k = d / 255;
    body.current?.setAttribute("opacity", (0.25 + 0.75 * k).toFixed(3));
    glow.current?.setAttribute("opacity", (0.45 * k).toFixed(3));
    if (dutyText.current) dutyText.current.textContent = t("led.duty", { duty: d });
  });

  return (
    <>
      <LedBreadboard body={body} glow={glow} dutyText={dutyText} />
      <Terminal log={term} title={t("led.terminal")} onCommand={run} />
      <ButtonRow aria-label={t("led.quick")}>
        {QUICK.map((c) => (
          <Button key={c} onClick={() => run(c)}>
            {c}
          </Button>
        ))}
      </ButtonRow>
    </>
  );
}
