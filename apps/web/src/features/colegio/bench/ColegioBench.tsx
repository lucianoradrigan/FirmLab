import type { PinState } from "@firmlab/sim-core";
import { type DeviceState, servoFromPin } from "@firmlab/sim-core/parts";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { splitSerial, toneOf } from "@/domain/emulator/serial-lines";
import { runnerHealthQuery } from "@/domain/emulator/runner-api";
import { deviceOf, lightVolts, liveOf, type WiredPart } from "@/domain/parts/live";
import { useEmulator } from "@/features/emulator/use-emulator";
import { PartLiveView } from "@/features/parts/sim/PartLiveView";
import { useModuleText } from "@/features/integration/module-text";
import { catalog } from "@/platform/module-registry";
import { Button, ButtonRow } from "@/ui/Button";
import { Terminal, useTerminalLog } from "@/ui/terminal/Terminal";
import { type BenchPart, type BenchSnapshot, brightnessOf, kindOf, knobVolts, UNO } from "./bench-logic";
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
}) {
  const { t } = useTranslation("colegio");
  const moduleText = useModuleText();
  const term = useTerminalLog();
  const health = useQuery(runnerHealthQuery);
  const canCompile = (props.compiles ?? true) && health.data?.ok === true && health.data.docker != null;
  const [edit, setEdit] = useState<string | null>(null);
  const [pins, setPins] = useState<ReadonlyMap<string, PinState>>(new Map());
  const [devices, setDevices] = useState<ReadonlyMap<string, DeviceState>>(new Map());
  const [lines, setLines] = useState<readonly string[]>([]);
  const [angle, setAngle] = useState<number | null>(null);
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const [knobs, setKnobs] = useState<Readonly<Record<string, number>>>({});
  const [cm, setCm] = useState(100);
  const [lux, setLux] = useState(300);
  const [ranEdited, setRanEdited] = useState(false);
  // Read by the engine's callbacks, which outlive a render.
  const inputs = useRef({ knobs: {} as Record<string, number>, lux: 300, cm: 100 });
  const frame = useRef(0);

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

  const emulator = useEmulator(UNO, (adapter) => {
    term.clear();
    setPins(new Map());
    setDevices(new Map());
    setLines([]);
    setAngle(null);
    setHeld(new Set());
    for (const p of wired) {
      const dev = p.wired ? deviceOf(p.wired) : null;
      if (!dev) continue;
      adapter.addDevice(p.id, dev.model, dev.pins, dev.options);
      if (dev.model === "hc-sr04") adapter.deviceInput(p.id, { cm: inputs.current.cm });
    }
    adapter.onDevice((e) => setDevices((m) => new Map(m).set(e.id, e.state)));
    adapter.onStatus((s) => {
      if (s.state === "running") applyInputs((pin, v) => adapter.setInput(pin, v));
    });
    let pending = "";
    adapter.onSerial(({ text }) => {
      const { lines: got, pending: rest } = splitSerial(pending, text);
      pending = rest;
      for (const line of got) term.line(line, toneOf(line));
      if (got.length) setLines((l) => [...l, ...got].slice(-MAX_LINES));
    });
    adapter.onPin(() => {
      if (frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        const next = new Map(adapter.pins());
        setPins(next);
        if (servoPin) setAngle((prev) => servoFromPin(next.get(servoPin), prev).angle ?? prev);
      });
    });
  });

  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const { onSnapshot } = props;
  useEffect(() => {
    onSnapshot?.({ lines, pins });
  }, [lines, pins, onSnapshot]);

  const own = props.onCodeChange !== undefined;
  const code = own ? (props.code ?? "") : (edit ?? props.code ?? "");
  const edited = own || (edit !== null && edit !== props.code);
  const start = () => {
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
      <div className={styles.grid}>
        <div className={styles.parts}>
          {wired.map((p) => {
            const name = moduleText.name(p.module);
            const kind = kindOf(p.module);
            if (kind === "led")
              return <LedView key={p.id} name={`${name}${p.color ? ` (${t(`bench.color.${p.color}`)})` : ""}`} color={p.color ?? "red"} brightness={brightnessOf(pins.get(p.pins["ANODE"] ?? ""))} />;
            if (kind === "button")
              return (
                <ButtonView
                  key={p.id}
                  name={name}
                  pressed={held.has(p.id)}
                  onPress={(down) => {
                    setHeld((h) => {
                      const next = new Set(h);
                      if (down) next.add(p.id);
                      else next.delete(p.id);
                      return next;
                    });
                    if (p.pins["OUT"]) emulator.setInput(p.pins["OUT"], down ? 0 : 1);
                  }}
                />
              );
            if (kind === "pot")
              return (
                <KnobView
                  key={p.id}
                  name={name}
                  value={knobs[p.id] ?? 512}
                  onChange={(v) => {
                    inputs.current.knobs = { ...inputs.current.knobs, [p.id]: v };
                    setKnobs(inputs.current.knobs);
                    if (p.pins["WIPER"]) emulator.setInput(p.pins["WIPER"], knobVolts(v));
                  }}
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
                  onCm: (v) => {
                    inputs.current.cm = v;
                    setCm(v);
                    emulator.deviceInput(p.id, { cm: v });
                  },
                  lux,
                  vcc: VCC,
                  onLux: (v) => {
                    inputs.current.lux = v;
                    setLux(v);
                    if (p.pins["DIVIDER"]) emulator.setInput(p.pins["DIVIDER"], lightVolts(v, VCC));
                  },
                  onKey: (i) => emulator.deviceInput(p.id, { key: i }),
                }}
              />
            );
          })}
        </div>
        <Terminal log={term} title={t("bench.monitor")} baud={props.baud ?? 9600} onCommand={(line) => emulator.writeSerial(`${line}\n`)} />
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
