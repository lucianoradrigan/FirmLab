import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BenchLive } from "@/features/bench/BenchEditor";
import { useTranslation } from "react-i18next";
import { splitSerial, toneOf } from "@/domain/emulator/serial-lines";
import { openedBaud } from "@/domain/emulator/serial-monitor";
import { runnerHealthQuery } from "@/domain/emulator/runner-api";
import { deviceOf, lightVolts, liveOf, type WiredPart } from "@/domain/parts/live";
import { RunTime } from "@/features/emulator/RunTime";
import { SerialTerminal } from "@/features/emulator/uart/SerialTerminal";
import { attachMonitor, useSerialMonitor } from "@/features/emulator/uart/use-serial-monitor";
import { useEmulator } from "@/features/emulator/use-emulator";
import { type LiveView, useLiveView, viewAt } from "@/features/emulator/use-live-view";
import { PartLiveView } from "@/features/parts/sim/PartLiveView";
import { useModuleText } from "@/features/integration/module-text";
import { catalog } from "@/platform/module-registry";
import { Button, ButtonRow } from "@/ui/Button";
import { useTerminalLog } from "@/ui/terminal/Terminal";
import { type BenchPart, type BenchSnapshot, kindOf, knobVolts, UNO } from "./bench-logic";
import styles from "./Bench.module.css";
import { ButtonView, KnobView, LedView } from "./SimpleParts";

const VCC = 5;
const LED_HEX: Readonly<Record<string, string>> = { red: "#ff2a1f", yellow: "#ffd21f", green: "#2bff5a", blue: "#3a7bff", white: "#ffffff" };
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
  const inputs = useRef({ knobs: {} as Record<string, number>, lux: 300, cm: 100 });

  const wired = props.parts.flatMap((p): (BenchPart & { wired?: WiredPart })[] => {
    if (kindOf(p.module) !== "part") return [p];
    const module = catalog.module(p.module);
    return module ? [{ ...p, wired: { id: p.id, module, pins: p.pins } }] : [];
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
  const partsScene = (at: LiveView, level: (pin: string) => number) => {
    const leds = new Map<string, { level: number; color: string }>();
    const servos = new Map<string, number>();
    const buzzing = new Set<string>();
    const servo = servoPin ? at.angles.get(servoPin) : undefined;
    for (const p of wired) {
      if (p.module === "led") leds.set(p.id, { level: level(p.pins["ANODE"] ?? ""), color: LED_HEX[p.color ?? "red"] ?? "#ff3030" });
      if (p.module === "servo" && servo !== undefined) servos.set(p.id, servo);
      if (p.wired && (p.module === "buzzer-active" || p.module === "buzzer-passive")) {
        const live = liveOf(p.wired, at.pins, null, null);
        if (live.kind === "buzzer" && live.state.sounding) buzzing.add(p.id);
      }
    }
    return { leds, servos, buzzing };
  };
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
      scene: { ...partsScene(view, (pin) => lightOf.get(pin) ?? 0), lcd: new Map(), pressed: held, knobs: knobMap, cm: cms, lux: luxes },
      running: emulator.phase.kind === "running",
      onPress: press,
      onKnob: (id, v) => turn(id, Math.round(v * 1023)),
      onCm: distance,
      onKey: (id, i) => emulator.deviceInput(id, { key: i }),
    };
    // the handlers read refs and the engine; the scene's state is what changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, held, knobs, cm, lux, props.parts, emulator.phase.kind]);
  // The 3D bench's own frames: what the simulation does, over the rest of the scene as React left it.
  const latest = useRef({ partsScene, scene: benchLive.scene });
  useEffect(() => {
    latest.current = { partsScene, scene: benchLive.scene };
  });
  const active = emulator.phase.kind === "running" || emulator.phase.kind === "stopped";
  const cursor = useRef<{ next: ReturnType<typeof playback.frames>; view: LiveView; key: string } | null>(null);
  const frameOf = useCallback(() => {
    const c = (cursor.current ??= { next: playback.frames(), view: { pins: new Map(), light: new Map(), devices: new Map(), angles: new Map(), live: true }, key: "" });
    const f = c.next(performance.now());
    c.view = viewAt(playback, f, c.view, servoPins);
    const { partsScene: at, scene } = latest.current;
    const now = at(c.view, (pin) => playback.pins.meanDuty(pin, f.from, f.to));
    const key = JSON.stringify([[...now.leds].map(([id, l]) => [id, Math.round(l.level * 200)]), [...now.servos], [...now.buzzing]]);
    // What React changed (a button, the knob) goes in with its own render.
    if (key === c.key) return null;
    c.key = key;
    return { ...scene, ...now };
  }, [playback, servoPins]);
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
  const failed = phase.kind === "build-failed" ? phase.build : null;

  return (
    <div className={styles.bench}>
      <ButtonRow aria-label={t("bench.controls")}>
        <Button disabled={!running && !props.hex && !canCompile} onClick={() => (running ? emulator.stop() : start())}>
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
                live={liveOf(p.wired, pins, devices.get(p.id) ?? null, p.module === "servo" ? angle : null)}
                controls={{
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
