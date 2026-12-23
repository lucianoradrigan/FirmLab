import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { autoBench, syncBench } from "@/domain/bench/layout";
import type { ProjectState } from "@/domain/integration";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { MODULES } from "@/platform/module-registry";
import { BenchEditor, type BenchLive } from "./BenchEditor";
import styles from "./Bench.module.css";

// Etapa 28B.6: the University's «This is how it will look»: next to the schematic, smaller, the
// automatic bench of the same circuit (or the project's own bench, kept in step with its pins). The
// part chosen here is chosen in the schematic and the other way round; «Enlarge» opens the whole
// bench. Nothing when the circuit has more than one board or a board without its pins listed.

const supplyMin = (m: string) => MODULES.get(m)?.supply?.min;

export function BenchReference(props: { readonly state: ProjectState; readonly selected: string | null; readonly onSelect: (part: string | null) => void; readonly title: string; /** Línea T, T2.5: what the board running on the page does. */ readonly live?: BenchLive | undefined }) {
  const { t } = useTranslation("bench");
  const dialog = useRef<HTMLDialogElement>(null);
  const [big, setBig] = useState(false);
  const [open] = useState(() => !(window.matchMedia?.("(max-width: 600px)").matches ?? false));
  const { state } = props;
  const bench = useMemo(() => {
    const empty = { breadboard: "protoboard-830" as const, items: [], wires: [] };
    const ctx = benchContext(state, state.bench ?? empty);
    if (!ctx) return null;
    return state.bench ? syncBench(state, state.bench, ctx, signalsOf, supplyMin) : autoBench(state, ctx, signalsOf, supplyMin);
  }, [state]);
  if (!bench || !(state.parts ?? []).length) return null;
  return (
    <details className={styles.reference} open={open}>
      <summary>{t("reference.title")}</summary>
      <p className={styles.hint}>{t("reference.note")}</p>
      {big ? null : <BenchEditor state={state} bench={bench} onBench={() => {}} readOnly compact selected={props.selected} onSelect={props.onSelect} title={props.title} {...(props.live ? { live: props.live } : {})} />}
      <button
        type="button"
        className={styles.enlarge}
        onClick={() => {
          setBig(true);
          dialog.current?.showModal();
        }}
      >
        {t("reference.enlarge")}
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-label={props.title} onClose={() => setBig(false)}>
        {big ? (
          <>
            <BenchEditor state={state} bench={bench} onBench={() => {}} readOnly selected={props.selected} onSelect={props.onSelect} title={props.title} {...(props.live ? { live: props.live } : {})} />
            <form method="dialog">
              <button type="submit" className={styles.enlarge}>
                {t("reference.close")}
              </button>
            </form>
          </>
        ) : null}
      </dialog>
    </details>
  );
}
