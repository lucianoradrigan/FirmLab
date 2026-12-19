import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { applyBench } from "@/domain/bench/connect";
import { currentStep, guideSteps, type NextMove, nextMove, stepDone } from "@/domain/bench/guide";
import { autoBench } from "@/domain/bench/layout";
import { type Bench, BenchSchema } from "@/domain/bench/model";
import type { Part, ProjectState } from "@/domain/integration";
import { type BenchLive, BenchEditor, type DrawerEntry } from "@/features/bench/BenchEditor";
import styles from "@/features/bench/Bench.module.css";
import { useModuleText } from "@/features/integration/module-text";
import { createPersistentStore, useStore } from "@/lib/storage";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { MODULES } from "@/platform/module-registry";
import type { BenchPart } from "./bench-logic";

// Etapa 28B.5: a Colegio project built on the bench. Each project keeps its own bench (in this
// browser, with the progress); it starts empty, with the guided build: a ghost for each step, done
// when the student's bench connects the same. «Build it for me» and «Tidy up» lay it out alone.

export const EMPTY_BENCH: Bench = { breadboard: "protoboard-830", items: [], wires: [] };
const store = createPersistentStore<Record<string, unknown>>("firmlab-colegio-banco", {});

/** A project's bench in this browser; `start` is what it shows before the student touched it (28.1.2). */
export function useColegioBench(id: string, start: Bench = EMPTY_BENCH): [Bench, (b: Bench) => void] {
  const all = useStore(store);
  const raw = all[id];
  const bench = useMemo(() => {
    const r = BenchSchema.safeParse(raw);
    return r.success ? r.data : start;
  }, [raw, start]);
  const set = useCallback((b: Bench) => store.set((m) => ({ ...m, [id]: b })), [id]);
  return [bench, set];
}

/** Undo and redo over a bench kept somewhere else. */
export function useBenchHistory(bench: Bench, commit: (b: Bench) => void) {
  const past = useRef<Bench[]>([]);
  const future = useRef<Bench[]>([]);
  const [, bump] = useState(0);
  return {
    push(next: Bench) {
      past.current = [...past.current.slice(-49), bench];
      future.current = [];
      commit(next);
      bump((n) => n + 1);
    },
    undo() {
      const prev = past.current.at(-1);
      if (!prev) return;
      past.current = past.current.slice(0, -1);
      future.current = [bench, ...future.current];
      commit(prev);
      bump((n) => n + 1);
    },
    redo() {
      const next = future.current[0];
      if (!next) return;
      future.current = future.current.slice(1);
      past.current = [...past.current, bench];
      commit(next);
      bump((n) => n + 1);
    },
    get canUndo() {
      return past.current.length > 0;
    },
    get canRedo() {
      return future.current.length > 0;
    },
  };
}

const supplyMin = (m: string) => MODULES.get(m)?.supply?.min;

/** The parts as the simulation runs them: what the bench connects; a part not on the bench, nothing. */
export function simParts(state: ProjectState, bench: Bench, colors: ReadonlyMap<string, BenchPart["color"]>): BenchPart[] {
  const ctx = benchContext(state, bench);
  if (!ctx) return (state.parts ?? []).map((p) => ({ id: p.id, module: p.module, pins: p.pins }));
  const built = applyBench(state, bench, ctx, signalsOf);
  return (built.parts ?? []).map((p) => {
    const placed = bench.items.some((i) => i.part === p.id);
    const color = colors.get(p.id);
    return { id: p.id, module: p.module, pins: placed ? p.pins : {}, ...(color ? { color } : {}) };
  });
}

export function ColegioBuild(props: {
  /** The project as it should be built (its parts and their pins). */
  readonly state: ProjectState;
  readonly bench: Bench;
  readonly onBench: (b: Bench) => void;
  readonly live: BenchLive;
  readonly title: string;
  /** Guided: the project's steps; free: «Create your own», with the kit's drawer. */
  readonly guided: boolean;
  readonly kit?: readonly string[];
  readonly onPlaceNew?: (module: string, at: Bench["items"][number]["at"], rot: number) => void;
  readonly onPartOption?: (part: string, options: Partial<NonNullable<Part["options"]>>) => void;
  /** Etapa 28.1.2: «Build it for me» shows (a teacher or the course may hide it). */
  readonly buildForMe?: boolean;
}) {
  const { t } = useTranslation("bench");
  const moduleText = useModuleText();
  const { state, bench } = props;
  const history = useBenchHistory(bench, props.onBench);
  const ctx = useMemo(() => benchContext(state, bench), [state, bench]);
  const steps = useMemo(() => (ctx && props.guided ? guideSteps(state, ctx, signalsOf, supplyMin) : []), [ctx, state, props.guided]);
  const now = ctx && steps.length ? currentStep(steps, state, bench, ctx, signalsOf) : null;
  const expected = useMemo(() => (props.guided ? [...new Set((state.parts ?? []).flatMap((p) => Object.values(p.pins)))] : []), [state.parts, props.guided]);
  const drawer: DrawerEntry[] = useMemo(() => {
    const out: DrawerEntry[] = [];
    if (props.guided) for (const p of state.parts ?? []) if (!bench.items.some((i) => i.part === p.id)) out.push({ key: p.id, part: p });
    for (const m of props.kit ?? []) out.push({ key: `kit:${m}`, module: m });
    out.push({ key: "r220", ohms: 220 }, { key: "r10k", ohms: 10_000 });
    return out;
  }, [props.guided, props.kit, state.parts, bench.items]);
  const auto = () => (ctx ? autoBench(state, ctx, signalsOf, supplyMin) : bench);
  // «Next step»: one part or one wire of the current step, with what it is for
  const [told, setTold] = useState<string | null>(null);
  const endText = (e: Bench["wires"][number]["a"]): string => {
    if ("board" in e) return ctx?.boardPins.find((b) => b.id === e.board)?.label ?? e.board;
    if ("hole" in e) {
      const rail = ctx?.grid.rails.find((r) => e.hole.startsWith(r.id));
      if (rail) return t(rail.sign === "+" ? "next.railPlus" : "next.railMinus");
      return t("next.row", { col: e.hole.replace(/^[a-j]/, "") });
    }
    return e.pin;
  };
  const moveText = (m: NextMove): string => {
    if (m.kind === "part") return t("next.part", { part: partName(m.part) });
    if (m.kind === "move") return t("next.move", { part: partName(m.part) });
    if (m.kind === "resistor") return t("next.resistor", { value: m.ohms >= 1000 ? `${m.ohms / 1000} kΩ` : `${m.ohms} Ω` });
    return t("next.wire", { from: endText(m.a), to: endText(m.b) });
  };
  const nextStep = () => {
    if (!ctx || now === null) return;
    const r = nextMove(steps, now, bench, ctx);
    if (!r) return setTold(t("next.stuck"));
    history.push(r.bench);
    setTold(moveText(r.move));
  };
  const changed = bench.items.length > 0 || bench.wires.length > 0;
  const partName = (id: string) => {
    const p = state.parts?.find((x) => x.id === id);
    if (!p) return id;
    const color = (p.options as { color?: string } | undefined)?.color;
    return color && p.module === "led" ? `${moduleText.name(p.module)} (${t(`color.${color}` as "color.red")})` : moduleText.name(p.module);
  };

  return (
    <div className={styles.center}>
      {props.guided && steps.length ? (
        <section className={styles.guide} aria-labelledby="bench-guide">
          <h3 id="bench-guide">{t("guide.title")}</h3>
          <p className={styles.hint}>{t("guide.lead")}</p>
          <ol>
            {steps.map((s, i) => {
              const done = ctx ? stepDone(s, state, bench, ctx, signalsOf) : false;
              return (
                <li key={s.kind === "part" ? s.part : "power"} className={done ? styles.stepDone : i === now ? styles.stepNow : undefined}>
                  {s.kind === "power" ? t("guide.power") : t("guide.part", { part: partName(s.part) })}
                  {done ? ` (${t("guide.stepDone")})` : i === now ? ` (${t("guide.now")})` : ""}
                </li>
              );
            })}
          </ol>
          {now === null ? <p className={styles.ok}>{t("guide.done")}</p> : null}
          {told && now !== null ? (
            <p className={styles.told} role="status">
              {told}
            </p>
          ) : null}
          <div className={styles.row}>
            <button type="button" className={styles.primary} disabled={now === null} onClick={nextStep}>
              {t("next.button")}
            </button>
            {props.buildForMe !== false ? (
              <button type="button" onClick={() => (!changed || window.confirm(t("guide.autoConfirm"))) && history.push(auto())}>
                {t("guide.auto")}
              </button>
            ) : null}
            <button type="button" disabled={!changed} onClick={() => window.confirm(t("guide.clearConfirm")) && history.push({ ...bench, items: [], wires: [] })}>
              {t("guide.clear")}
            </button>
          </div>
        </section>
      ) : null}
      <BenchEditor
        state={state}
        bench={bench}
        onBench={history.push}
        drawer={drawer}
        live={props.live}
        ghost={now !== null ? (steps[now]?.ghost ?? null) : null}
        expected={now === null ? expected : []}
        reveal={now === null ? steps.length : now}
        history={history}
        onTidy={() => (!changed || window.confirm(t("tidyConfirm"))) && history.push(auto())}
        title={props.title}
        {...(props.onPlaceNew ? { onPlaceNew: (m: string, item: { at: Bench["items"][number]["at"]; rot: number }) => props.onPlaceNew?.(m, item.at, item.rot) } : {})}
        {...(props.onPartOption ? { onPartOption: props.onPartOption } : {})}
      />
    </div>
  );
}
