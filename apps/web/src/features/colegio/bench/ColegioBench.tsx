import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BenchLive } from "@/features/bench/BenchEditor";
import { useTranslation } from "react-i18next";
import { splitSerial, toneOf } from "@/domain/emulator/serial-lines";
import { openedBaud } from "@/domain/emulator/serial-monitor";
import { runnerHealthQuery } from "@/domain/emulator/runner-api";
import { deviceOf, lightVolts, liveOf, type WiredPart, wiringOf } from "@/domain/parts/live";
import { RunTime } from "@/features/emulator/RunTime";
import { SerialTerminal } from "@/features/emulator/uart/SerialTerminal";
import { attachMonitor, useSerialMonitor } from "@/features/emulator/uart/use-serial-monitor";
import { useEmulator } from "@/features/emulator/use-emulator";
import { useLiveView } from "@/features/emulator/use-live-view";
import { sceneFrom, sceneKey, sceneOf, type ScenePart, Shafts } from "@/domain/parts/scene-live";
import { useLoads, useOff, useShafts } from "@/features/parts/sim/use-shafts";
import { PartLiveView } from "@/features/parts/sim/PartLiveView";
import { useModuleText } from "@/features/integration/module-text";
import type { Part } from "@/domain/integration";
import { catalog } from "@/platform/module-registry";
import { Button, ButtonRow } from "@/ui/Button";
import { useTerminalLog } from "@/ui/terminal/Terminal";
import { type BenchPart, type BenchSnapshot, kindOf, knobVolts, UNO } from "./bench-logic";
import styles from "./Bench.module.css";
import { ButtonView, KnobView, LedView } from "./SimpleParts";

const VCC = 5;
const MAX_LINES = 400;

/**
 * Etapa 24.2: a Colegio project on the simulated Uno. Without changes, the project's compiled .hex
 * runs here, in the browser, with no compiler and no Internet (Lite). Changed code needs a compiler:
 * the course server's or this computer's (Standard); without one the page says so and runs the
 * project's own code. The parts are drawn live and the student moves the ones that read the world.
 */
export function ColegioBench(props: {
  readonly lab: string;
  readonly parts: readonly BenchPart[];
  /** The project's code, as the student starts from it; null while it loads. */
  readonly code: string | null;
  /** The compiled project, for running without a compiler. */
  readonly hex: string | undefined;
  readonly onSnapshot?: (snap: BenchSnapshot) => void;
  /** Whether the runner knows this lab, so a changed version can be compiled (a project: yes). */
  readonly compiles?: boolean;
  /** «Crea el tuyo»: the code is the student's own, kept by the page; it always needs a compiler. */
  readonly onCodeChange?: (code: string) => void;
  /** The serial speed the code opens (the Colegio projects: 9600; the parts' examples: 115200). */
  readonly baud?: number;
  /** T2c.3: why «Try it» must not run yet; a run in progress stops. */
  readonly blocked?: string | null;
  /** Etapa 28B: the bench, drawn with what the simulation does and the parts the student touches. */
  readonly renderBench?: (live: BenchLive) => ReactNode;
}) {
  const { t } = useTranslation("colegio");
  const moduleText = useModuleText();
  const term = useTerminalLog();
  const health = useQuery(runnerHealthQuery);
  const canCompile = (props.compiles ?? true) && health.data?.ok === true && health.data.docker != null;
  const [edit, setEdit] = useState<string | null>(null);
  const [lines, setLines] = useState<readonly string[]>([]);
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const [knobs, setKnobs] = useState<Readonly<Record<string, number>>>({});
  const [cm, setCm] = useState(100);
  const [lux, setLux] = useState(300);
  const [ranEdited, setRanEdited] = useState(false);
  // Read by the engine's callbacks, which outlive a render.
  const offNow = useRef<ReadonlySet<string>>(new Set());
  const inputs = useRef({ knobs: {} as Record<string, number>, lux: 300, cm: 100 });

  // The same parts as a project has them, to know what feeds a motor (T2b.3).
  const asParts = props.parts.map((p): Part => ({ id: p.id, module: p.module, board: UNO, pins: { ...p.pins } }));
  const wiringFor = (id: string) => wiringOf(asParts.find((p) => p.id === id)!, asParts, catalog.module);
  const wired = props.parts.flatMap((p): (BenchPart & { wired?: WiredPart })[] => {
    if (kindOf(p.module) !== "part") return [p];
    const module = catalog.module(p.module);
    return module ? [{ ...p, wired: { id: p.id, module, pins: p.pins, ...wiringFor(p.id) } }] : [];
  });
  const servoPin = props.parts.find((p) => p.module === "servo")?.pins["SIGNAL"];

  const applyInputs = (set: (pin: string, value: number) => void) => {
    for (const p of props.parts) {
      const kind = kindOf(p.module);
      if (kind === "button" && p.pins["OUT"]) set(p.pins["OUT"], 1);
      if (kind === "pot" && p.pins["WIPER"]) set(p.pins["WIPER"], knobVolts(inputs.current.knobs[p.id] ?? 512));
      if (p.module === "ldr" && p.pins["DIVIDER"]) set(p.pins["DIVIDER"], lightVolts(inputs.current.lux, VCC));
    }
  };

  // Línea T, T3.3: a project's monitor opens at its own program's speed, whatever the student edits.
  const own = props.onCodeChange !== undefined;
  const monitor = useSerialMonitor(props.baud ?? (own ? null : openedBaud([props.code ?? ""])) ?? 9600);
  const emulator = useEmulator(UNO, (adapter) => {
    term.clear();
    attachMonitor(monitor, adapter);
    setLines([]);
    setHeld(new Set());
    for (const p of wired) {
      const dev = p.wired ? deviceOf(p.wired) : null;
      if (!dev) continue;
      adapter.addDevice(p.id, dev.model, dev.pins, dev.options);
      if (dev.model === "stepper" && p.wired?.holder) adapter.deviceInput(p.id, { power: offNow.current.has(p.wired.holder) ? 0 : 1 });
      if (dev.model === "hc-sr04") adapter.deviceInput(p.id, { cm: inputs.current.cm });
    }
    adapter.onStatus((s) => {
      if (s.state === "running") applyInputs((pin, v) => adapter.setInput(pin, v));
    });
    let pending = "";
    let shown = "";
    adapter.onSerial(({ text }) => {
      const seen = splitSerial(shown, monitor.hear(text));
      shown = seen.pending;
      for (const line of seen.lines) term.line(line, toneOf(line));
      // The steps judge what the program says, not whether the monitor's speed lets it be read.
      const { lines: got, pending: rest } = splitSerial(pending, text);
      pending = rest;
      if (got.length) setLines((l) => [...l, ...got].slice(-MAX_LINES));
    });
  });
  // Línea T, T1.5: the panel and the 2D view read the recording ten times a second; the 3D bench,
  // frame by frame (frameOf). No pin event renders anything by itself.
  const { playback } = emulator.time;
  const servoPins = useMemo(() => (servoPin ? [servoPin] : []), [servoPin]);
  const view = useLiveView(playback, servoPins);
  const { pins, light: lightOf, devices } = view;
  const angle = servoPin ? (view.angles.get(servoPin) ?? null) : null;

  const press = (id: string, down: boolean) => {
    const p = props.parts.find((x) => x.id === id);
    if (!p || kindOf(p.module) !== "button") return;
    setHeld((h) => {
      const next = new Set(h);
      if (down) next.add(id);
      else next.delete(id);
      return next;
    });
    if (p.pins["OUT"]) emulator.setInput(p.pins["OUT"], down ? 0 : 1);
  };
  // The engine's callbacks read the inputs from the ref, kept in step with the state here.
  useEffect(() => {
    inputs.current = { knobs: { ...knobs }, lux, cm };
  }, [knobs, lux, cm]);
  const turn = (id: string, v: number) => {
    const p = props.parts.find((x) => x.id === id);
    if (!p) return;
    setKnobs((k) => ({ ...k, [id]: v }));
    if (p.pins["WIPER"]) emulator.setInput(p.pins["WIPER"], knobVolts(v));
  };
  const distance = (id: string, v: number) => {
    setCm(v);
    emulator.deviceInput(id, { cm: v });
  };
  const light = (id: string, v: number) => {
    const p = props.parts.find((x) => x.id === id);
    setLux(v);
    if (p?.pins["DIVIDER"]) emulator.setInput(p.pins["DIVIDER"], lightVolts(v, VCC));
  };

  // What the bench shows of the simulation (Etapa 28B.4): the part ids are the bench's item ids.
  const shafts = useMemo(() => new Shafts(playback), [playback]);
  const loads = useLoads(shafts);
  const off = useOff(shafts);
  useEffect(() => {
    offNow.current = off;
  }, [off]);
  const flip = (holder: string) => {
    const on = off.has(holder);
    shafts.setPower(holder, on);
    for (const p of wired) if (p.wired?.holder === holder && p.wired.module.simulation.part === "stepper") emulator.deviceInput(p.id, { power: on ? 1 : 0 });
  };
  const shaftNow = useShafts(playback, shafts, wired.flatMap((p) => p.wired ?? []));
  const parts3d = props.parts.flatMap((p): ScenePart[] => {
    const module = catalog.module(p.module);
    return module ? [{ id: p.id, module, pins: p.pins, color: p.color, ...wiringFor(p.id) }] : [];
  });
  const benchLive = useMemo((): BenchLive => {
    const cms = new Map<string, number>();
    const luxes = new Map<string, number>();
    const knobMap = new Map<string, number>();
    for (const p of wired) {
      if (p.module === "potentiometer") knobMap.set(p.id, (knobs[p.id] ?? 512) / 1023);
      if (p.module === "hc-sr04") cms.set(p.id, cm);
      if (p.module === "ldr") luxes.set(p.id, lux);
    }
    return {
      scene: {
        ...sceneOf(parts3d, {
          pins,
          light: (pin) => lightOf.get(pin) ?? 0,
          angle: (pin) => view.angles.get(pin) ?? null,
          device: (id) => devices.get(id) ?? null,
          shaft: (id) => shaftNow.get(id) ?? null,
        }),
        lcd: new Map(),
        pressed: held,
        knobs: knobMap,
        cm: cms,
        lux: luxes,
        off,
      },
      running: emulator.phase.kind === "running",
      onPress: press,
      onKnob: (id, v) => turn(id, Math.round(v * 1023)),
      onCm: distance,
      onKey: (id, i) => emulator.deviceInput(id, { key: i }),
      onSwitch: flip,
    };
    // the handlers read refs and the engine; the scene's state is what changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, shaftNow, held, knobs, cm, lux, off, props.parts, emulator.phase.kind]);
  // The 3D bench's own frames: what the simulation does, over the rest of the scene as React left it.
  const latest = useRef({ parts: parts3d, scene: benchLive.scene });
  useEffect(() => {
    latest.current = { parts: parts3d, scene: benchLive.scene };
  });
  const active = emulator.phase.kind === "running" || emulator.phase.kind === "stopped";
  const cursor = useRef<{ next: ReturnType<typeof playback.frames>; angles: Map<string, number>; key: string } | null>(null);
  const frameOf = useCallback(() => {
    const c = (cursor.current ??= { next: playback.frames(), angles: new Map(), key: "" });
    const { parts, scene } = latest.current;
    const now = sceneFrom(playback, shafts, parts, c.next(performance.now()), c.angles);
    const key = sceneKey(now);
    // What React changed (a button, the knob) goes in with its own render.
    if (key === c.key) return null;
    c.key = key;
    return { ...scene, ...now };
  }, [playback, shafts]);
  const { onSnapshot } = props;
  // A guided step looks at what the program does, not at the past the student is going over.
  useEffect(() => {
    if (view.live) onSnapshot?.({ lines, pins });
  }, [lines, pins, view.live, onSnapshot]);

  const code = own ? (props.code ?? "") : (edit ?? props.code ?? "");
  const edited = own || (edit !== null && edit !== props.code);
  const start = () => {
    // The student's own program has no lab speed: the monitor opens at the one it starts with.
    if (own) monitor.preset(openedBaud([code]) ?? 9600);
    if ((edited || !props.hex) && canCompile) {
      setRanEdited(true);
      void emulator.run(props.lab, { "main.cpp": code }, true);
      return;
    }
    setRanEdited(false);
    if (props.hex) void emulator.run(props.lab, {}, false, new URL(props.hex, document.baseURI).href);
  };
  const phase = emulator.phase;
  const running = phase.kind === "running" || phase.kind === "starting" || phase.kind === "building";
  const { stop } = emulator;
  const mustStop = Boolean(props.blocked) && running;
  useEffect(() => {
    if (mustStop) stop();
  }, [mustStop, stop]);
  const failed = phase.kind === "build-failed" ? phase.build : null;

  return (
    <div className={styles.bench}>
      <ButtonRow aria-label={t("bench.controls")}>
        <Button disabled={!running && ((!props.hex && !canCompile) || Boolean(props.blocked))} onClick={() => (running ? emulator.stop() : start())}>
          {running ? t("bench.stop") : t("bench.run")}
        </Button>
        <Button disabled={phase.kind !== "running"} onClick={() => emulator.reset()}>
          {t("bench.reset")}
        </Button>
      </ButtonRow>
      <p className={styles.status} role="status">
        {t(`bench.phase.${phase.kind === "build-failed" ? "buildFailed" : phase.kind}`)}
        {phase.kind === "running" && !ranEdited && edited ? ` ${t("bench.originalRunning")}` : ""}
      </p>
      {props.blocked ? (
        <p className={styles.note} role="status">
          {props.blocked}
        </p>
      ) : null}
      {!props.hex && !canCompile && <p className={styles.note}>{t("bench.needsCompiler")}</p>}
      {failed && (
        <div role="alert">
          <p>{t("bench.fix")}</p>
          <ul className={styles.diagnostics}>
            {failed.diagnostics
              .filter((d) => d.severity === "error")
              .slice(0, 5)
              .map((d) => (
                <li key={`${d.line}-${d.column}-${d.message}`}>{t("bench.line", { line: d.line, message: d.message })}</li>
              ))}
          </ul>
        </div>
      )}
      <RunTime emulator={emulator} />
      {props.renderBench ? props.renderBench(active ? { ...benchLive, frame: frameOf } : benchLive) : null}
      <div className={styles.grid}>
        <div className={styles.parts} aria-label={props.renderBench ? t("bench.panelControls") : undefined}>
          {wired.map((p) => {
            const name = moduleText.name(p.module);
            const kind = kindOf(p.module);
            if (kind === "led")
              return <LedView key={p.id} name={`${name}${p.color ? ` (${t(`bench.color.${p.color}`)})` : ""}`} color={p.color ?? "red"} brightness={lightOf.get(p.pins["ANODE"] ?? "") ?? 0} />;
            if (kind === "button")
              return (
                <ButtonView
                  key={p.id}
                  name={name}
                  pressed={held.has(p.id)}
                  onPress={(down) => press(p.id, down)}
                />
              );
            if (kind === "pot")
              return (
                <KnobView
                  key={p.id}
                  name={name}
                  value={knobs[p.id] ?? 512}
                  onChange={(v) => turn(p.id, v)}
                />
              );
            if (!p.wired) return null;
            return (
              <PartLiveView
                key={p.id}
                name={name}
                live={liveOf(p.wired, pins, devices.get(p.id) ?? null, p.module === "servo" ? angle : null, off)}
                shaft={shaftNow.get(p.id)}
                controls={{
                  onSwitch: () => flip(p.id),
                  load: loads.get(p.id) ?? 0,
                  onLoad: (v) => shafts.setLoad(p.id, v),
                  cm,
                  onCm: (v) => distance(p.id, v),
                  lux,
                  vcc: VCC,
                  onLux: (v) => light(p.id, v),
                  onKey: (i) => emulator.deviceInput(p.id, { key: i }),
                }}
              />
            );
          })}
        </div>
        <SerialTerminal
          simple
          log={term}
          title={t("bench.monitor")}
          monitor={monitor}
          capabilities={emulator.time.capabilities}
          onCommand={(line) => emulator.writeSerial(monitor.say(`${line}\n`))}
        />
      </div>
      <details className={styles.codeBox} open={own || undefined}>
        <summary>{t("bench.code.title")}</summary>
        {own ? null : (
          <p className={styles.note}>{canCompile ? t("bench.code.canCompile") : (props.compiles ?? true) ? t("bench.code.lite") : t("bench.code.example")}</p>
        )}
        <label className={styles.codeLabel}>
          <span>{t("bench.code.label")}</span>
          <textarea
            className={styles.code}
            dir="ltr"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            rows={18}
            value={code}
            readOnly={!own && !canCompile}
            onChange={(e) => (own ? props.onCodeChange?.(e.target.value) : setEdit(e.target.value))}
          />
        </label>
        <ButtonRow>
          {own ? null : (
            <Button disabled={!edited} onClick={() => setEdit(null)}>
              {t("bench.code.restore")}
            </Button>
          )}
          <Button onClick={() => void navigator.clipboard?.writeText(code)}>{t("bench.code.copy")}</Button>
        </ButtonRow>
      </details>
    </div>
  );
}
