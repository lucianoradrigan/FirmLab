import { type FormEvent, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LazyEmulatorPanel, type RunMode, RunModeSwitch } from "@/features/emulator/RunMode";
import type { PinState } from "@embedded-ia/sim-core/types";
import { useLocaleInfo } from "@/i18n/use-locale";
import { useBehavioralSim } from "@/platform/use-behavioral-sim";
import { Button } from "@/ui/Button";
import type { WidgetProps } from "@/widgets/types";
import { configProblem, DUTIES, type PwmConfig, pwmFirmware, pwmHz } from "./pwm-firmware";
import styles from "./stm32.module.css";

const LAB: Omit<PwmConfig, "pin"> = { clockHz: 170e6, psc: 169, arr: 999 };

/** Scope trace: two periods of the PWM, 0..1 duty, in a 400 × 120 plot. */
function tracePath(duty: number): string {
  const high = 20;
  const low = 100;
  let d = `M 0 ${low}`;
  for (let p = 0; p < 2; p++) {
    const x0 = p * 200;
    const x1 = x0 + 200 * duty;
    d += ` L ${x0} ${low} L ${x0} ${high} L ${x1} ${high} L ${x1} ${low} L ${x0 + 200} ${low}`;
  }
  return d;
}

/**
 * ST-21 preview: set TIM3 as CubeMX would, "flash" it, and read the PWM on a scope. The trace and
 * the readouts come from the simulated pin (the SimAdapter contract), never from the form.
 */
function SimulatedPwm({ lesson }: WidgetProps) {
  const { t } = useTranslation("labs-stm32");
  const { tag } = useLocaleInfo();
  const pin = lesson.previewMode ?? "PA6";
  const formId = useId();
  const [draft, setDraft] = useState({ mhz: "170", psc: "169", arr: "999" });
  const [config, setConfig] = useState<PwmConfig>({ ...LAB, pin });
  const [firmware, setFirmware] = useState(() => pwmFirmware({ ...LAB, pin }));
  const [signal, setSignal] = useState<PinState | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // A variant moves TIM3_CH1 to another pin: regenerate for it.
  if (config.pin !== pin) {
    const next = { ...config, pin };
    setConfig(next);
    setFirmware(pwmFirmware(next));
  }

  useBehavioralSim(firmware, box, (sim) => {
    setSignal(null);
    sim.onPin((e) => {
      if (e.pin === pin) setSignal(e.state);
    });
  });

  const candidate: PwmConfig = {
    clockHz: Number(draft.mhz) * 1e6,
    psc: Number(draft.psc),
    arr: Number(draft.arr),
    pin,
  };
  const problem = Number(draft.mhz) > 0 ? configProblem(candidate) : "clock";

  function flash(e: FormEvent) {
    e.preventDefault();
    if (problem) return;
    setConfig(candidate);
    setFirmware(pwmFirmware(candidate));
  }

  const number = (v: number, digits = 2) =>
    new Intl.NumberFormat(tag, { maximumFractionDigits: digits }).format(v);
  const duty = signal?.kind === "pwm" ? signal.duty : 0;
  const hz = signal?.kind === "pwm" ? signal.hz : 0;

  return (
    <div ref={box} className={styles.sim}>
      <form className={styles.cube} onSubmit={flash} aria-labelledby={`${formId}-t`}>
        <p id={`${formId}-t`} className={styles.formTitle}>
          {t("pwm.form", { pin })}
        </p>
        {(
          [
            ["mhz", t("pwm.clock")],
            ["psc", "PSC"],
            ["arr", "ARR"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className={styles.field}>
            <span>{label}</span>
            <input
              inputMode="numeric"
              value={draft[key]}
              aria-invalid={problem === key || (key === "mhz" && problem === "clock") || undefined}
              onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
            />
          </label>
        ))}
        <Button type="submit" disabled={Boolean(problem)}>
          {t("pwm.flash")}
        </Button>
        <p className={styles.formula} aria-live="polite">
          {problem
            ? t(`pwm.problem.${problem}`)
            : t("pwm.expect", { hz: number(pwmHz(candidate)) })}
        </p>
      </form>

      <figure className={styles.scope}>
        <svg viewBox="0 0 400 120" role="img" aria-label={t("pwm.scope", { pin })}>
          {Array.from({ length: 9 }, (_, i) => (
            <line key={`v${i}`} x1={i * 50} y1={0} x2={i * 50} y2={120} className={styles.grid} />
          ))}
          {Array.from({ length: 5 }, (_, i) => (
            <line key={`h${i}`} x1={0} y1={i * 30} x2={400} y2={i * 30} className={styles.grid} />
          ))}
          <path d={tracePath(duty)} className={styles.trace} />
        </svg>
        <figcaption>
          <dl className={styles.readouts}>
            <div>
              <dt>{t("pwm.freq")}</dt>
              <dd>{t("pwm.hz", { hz: number(hz) })}</dd>
            </div>
            <div>
              <dt>{t("pwm.duty")}</dt>
              <dd>{number(duty * 100, 1)} %</dd>
            </div>
            <div>
              <dt>CCR</dt>
              <dd>
                {Math.round(duty * (config.arr + 1))} / {config.arr + 1}
              </dd>
            </div>
          </dl>
          <p className={styles.steps}>{t("pwm.steps", { duties: DUTIES.join(" → ") })}</p>
        </figcaption>
      </figure>
    </div>
  );
}

const BOARD = "nucleo-g474re";

/**
 * ST-21: simulated (the lab's logic in the browser, with its insides drawn) or emulated (the
 * handbook's C, compiled with ST's HAL and run in Renode: only what leaves the chip is visible).
 */
export function PwmPreview(props: WidgetProps) {
  const { t } = useTranslation("labs-stm32");
  const [mode, setMode] = useState<RunMode>("simulated");
  return (
    <div className={styles.sim}>
      <RunModeSwitch board={BOARD} value={mode} onChange={setMode} />
      {mode === "simulated" ? (
        <SimulatedPwm {...props} />
      ) : (
        <>
          <p className={styles.steps}>{t("pwm.emulatedNote")}</p>
          <LazyEmulatorPanel board={BOARD} lab="ST-21" />
        </>
      )}
    </div>
  );
}
