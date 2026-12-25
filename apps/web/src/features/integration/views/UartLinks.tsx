import { diagnoseUart } from "@firmlab/sim-core/diagnosis";
import { formatName, sameLine, type UartLinkState } from "@firmlab/sim-core/serial";
import type { UartConfig } from "@firmlab/sim-core/protocol";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { UartLinkPlan } from "@/domain/connections/uart-links";
import { linkFacts } from "@/domain/facts";
import { usePublishFacts } from "@/features/assistant/screen-context";
import { Diagnoses } from "@/features/diagnosis/Diagnoses";
import type { UartHub } from "./uart-hub";
import styles from "./Views.module.css";

const LOOK_MS = 500;

interface Look {
  readonly state: UartLinkState | null;
  readonly outdated: readonly string[];
  readonly running: { readonly a: boolean; readonly b: boolean };
  readonly formats: { readonly a: UartConfig | null; readonly b: UartConfig | null };
}

/** Línea T, T3.5: each serial link of the project: whether it can work, what crossed it and how. */
export function UartLinks(props: { readonly hub: UartHub; readonly plans: readonly UartLinkPlan[]; readonly nameOf: (board: string) => string }) {
  const { t, i18n } = useTranslation("integration");
  const { hub, plans, nameOf } = props;
  const [looks, setLooks] = useState<ReadonlyMap<string, Look>>(new Map());
  useEffect(() => {
    hub.setPlans(plans);
    const look = () => setLooks(new Map(plans.map((p) => [p.key, { state: hub.state(p.key), running: hub.running(p), outdated: hub.outdated(p), formats: hub.formats(p) }])));
    const timer = window.setInterval(look, LOOK_MS);
    return () => window.clearInterval(timer);
  }, [hub, plans]);
  // Línea T, T5: what the links' rules found; the list below says speeds and wires its own way.
  const found = useMemo(
    () =>
      plans.flatMap((plan) => {
        const look = looks.get(plan.key);
        const lost = (look?.state?.a.errors.overrun ?? 0) + (look?.state?.b.errors.overrun ?? 0);
        return diagnoseUart({ names: [nameOf(plan.a), nameOf(plan.b)], a: look?.formats.a ?? null, b: look?.formats.b ?? null, errors: { overrun: lost }, straight: plan.problem === "straight" });
      }),
    [plans, looks, nameOf],
  );
  usePublishFacts(plans.map((p) => linkFacts(p.problem, looks.get(p.key)?.state ?? null)).filter(Boolean).join("\n"));
  if (plans.length === 0) return null;
  const number = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 0 });
  return (
    <>
    <Diagnoses quiet list={found} />
    <ul className={styles.uartLinks} aria-label={t("uartLink.title")}>
      {plans.map((plan) => {
        const names = { a: props.nameOf(plan.a), b: props.nameOf(plan.b) };
        const look = looks.get(plan.key);
        const { a, b } = look?.formats ?? { a: null, b: null };
        const both = look?.running.a && look.running.b;
        const differ = a && b && !sameLine(a, b);
        const way = (side: "a" | "b") => {
          const w = look?.state?.[side];
          if (!w || !(side === "a" ? plan.ab : plan.ba)) return null;
          const errors = Object.values(w.errors).reduce((n, e) => n + e, 0);
          return (
            <li key={side}>
              {t("uartLink.way", { from: names[side], to: names[side === "a" ? "b" : "a"], sent: number(w.sent), received: number(w.received), errors: number(errors), lost: number(w.lost) })}
            </li>
          );
        };
        return (
          <li key={plan.key}>
            <strong>{t(plan.usb ? "uartLink.usb" : "uartLink.name", names)}</strong>
            <div role="status">
              {plan.problem ? <p>{t(`uartLink.problem.${plan.problem}`, names)}</p> : null}
              {look?.outdated.map((board) => (
                <p key={board}>{t("uartLink.outdated", { board: nameOf(board) })}</p>
              ))}
              {!plan.problem && !both ? <p className={styles.muted}>{t("uartLink.waiting")}</p> : null}
              {differ ? <p>{t("uartLink.speeds", { ...names, fa: `${number(a.baud)} (${formatName(a)})`, fb: `${number(b.baud)} (${formatName(b)})` })}</p> : null}
            </div>
            {both && (plan.ab || plan.ba) ? (
              <>
                <ul>
                  {way("a")}
                  {way("b")}
                </ul>
                {look?.state?.skewMs != null ? <p className={styles.muted}>{t("uartLink.skew", { ms: number(Math.abs(look.state.skewMs)), ahead: look.state.skewMs >= 0 ? names.a : names.b })}</p> : null}
              </>
            ) : null}
            {!plan.usb && [plan.a, plan.b].includes("arduino-uno-r3") && plan.problem !== "noEngine" ? <p className={styles.muted}>{t("uartLink.unoUsb")}</p> : null}
          </li>
        );
      })}
    </ul>
    </>
  );
}
