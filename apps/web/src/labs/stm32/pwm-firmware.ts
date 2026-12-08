// The logic of the handbook's ST-21 (lab_projects/09_expanded/ST-21/main.c) on the NUCLEO-G474RE:
// TIM3 CH1 in PWM mode 1, and pwm_demo() stepping the compare value through 25, 50 and 75 % of the
// period once per second. The timer settings are what CubeMX generates; changing them means
// regenerating and flashing again, so the preview builds a new firmware for each setting.
import type { BehavioralFirmware } from "@embedded-ia/sim-core/behavioral";

/** The timer setup CubeMX generates (TIM3 is a 16-bit timer). */
export interface PwmConfig {
  /** TIM3 kernel clock, Hz (170 MHz with the default clock tree). */
  readonly clockHz: number;
  readonly psc: number;
  readonly arr: number;
  /** The pin routed to TIM3_CH1: PA6 (D12) or PB4 (D5). */
  readonly pin: string;
}

export const DUTIES = [25, 50, 75] as const;
export const MAX_16BIT = 65_535;

/** What pwm_demo() has done so far: the step of the duty table it is on. */
export interface PwmState {
  readonly step: number;
}

/** f = f_TIM / ((PSC + 1) · (ARR + 1)), the formula the lab asks you to compute. */
export const pwmHz = ({ clockHz, psc, arr }: PwmConfig): number => clockHz / ((psc + 1) * (arr + 1));

/** `ccr = (period * duties[i]) / 100U`, in integer arithmetic as in the C code. */
export const compare = (arr: number, duty: number): number => Math.floor(((arr + 1) * duty) / 100);

/** Why CubeMX would refuse a setting, or undefined when it is valid. */
export function configProblem({ psc, arr }: PwmConfig): "psc" | "arr" | undefined {
  if (!Number.isInteger(psc) || psc < 0 || psc > MAX_16BIT) return "psc";
  if (!Number.isInteger(arr) || arr < 1 || arr > MAX_16BIT) return "arr";
  return undefined;
}

export function pwmFirmware(config: PwmConfig): BehavioralFirmware<PwmState> {
  if (configProblem(config)) throw new Error(`Invalid TIM3 setting: ${configProblem(config)}`);
  const hz = pwmHz(config);
  return {
    boot: () => ({ state: { step: 0 } }),
    // HAL_Delay(1000) between compare updates: the step is a pure function of time.
    advance: (_state, _from, to) => ({ state: { step: Math.floor(to / 1000) % DUTIES.length } }),
    pins: (state) => {
      const ccr = compare(config.arr, DUTIES[state.step] ?? DUTIES[0]);
      return { [config.pin]: { kind: "pwm", hz, duty: ccr / (config.arr + 1) } };
    },
  };
}
