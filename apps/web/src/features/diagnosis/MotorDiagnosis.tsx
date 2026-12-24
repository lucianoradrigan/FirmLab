import { diagnoseMotor, type Diagnosis, MOTOR_STILL_MS, MOTOR_UNSEEN, watchMotor } from "@firmlab/sim-core/diagnosis";
import { useEffect, useRef, useState } from "react";
import { Diagnoses } from "./Diagnoses";

const NONE: readonly Diagnosis[] = [];

/** Línea T, T5: a motor asked to turn that never has: standby, or no PWM. It waits before it speaks. */
export function MotorDiagnosis({ name, blocked, driven }: { readonly name: string; readonly blocked: "standby" | "no-pwm" | null; readonly driven: boolean }) {
  const watch = useRef(MOTOR_UNSEEN);
  const [list, setList] = useState(NONE);
  useEffect(() => {
    const look = () => {
      const t = performance.now();
      watch.current = watchMotor(watch.current, t, blocked, driven);
      const found = diagnoseMotor(name, watch.current, t, blocked);
      setList((before) => (found.length || before.length ? found : before));
    };
    const first = window.setTimeout(look, 0);
    const later = window.setTimeout(look, MOTOR_STILL_MS + 50);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(later);
    };
  }, [name, blocked, driven]);
  return <Diagnoses list={list} />;
}
