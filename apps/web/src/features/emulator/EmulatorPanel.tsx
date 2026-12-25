import type { EmulatorAdapter, PinState, PowerSnapshot } from "@firmlab/sim-core";
import { isModelledSensor, readingValues, type TimingMode } from "@firmlab/sim-core/sensors";
import { useQuery } from "@tanstack/react-query";
import { diagnoseI2c } from "@firmlab/sim-core/diagnosis";
import { Suspense, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { describeBuild, serialTail } from "@/domain/assistant/screen";
import { BOARD_ANALOG, BOARD_ENGINE, BOARD_I2C, BOARD_INPUTS, PYTHON_BOARDS, SERIAL_EOL } from "@/domain/emulator/pins";
import { type Diagnostic, firmwareDownloadUrl, labSourceQuery, runnerHealthQuery } from "@/domain/emulator/runner-api";
import { wasmEnvOf, wasmLabFiles, wasmLabOf } from "@/domain/emulator/wasm-labs";
import { splitSerial, toneOf } from "@/domain/emulator/serial-lines";
import { openedBaud } from "@/domain/emulator/serial-monitor";
import { appendI2cLog, describeI2cLog, EMPTY_I2C_LOG, type I2cLogState } from "@/domain/emulator/i2c-log";
import { avatarMoments } from "@/features/assistant/avatar-moments";
import { firmwareEnvQuery } from "@/features/code/queries";
import { momentOfBuild } from "@/features/assistant/avatar-state";
import { screenContext, usePublishScreen } from "@/features/assistant/screen-context";
import { Button, ButtonRow } from "@/ui/Button";
import { ChoiceGroup } from "@/ui/ChoiceGroup";
import { Terminal, useTerminalLog } from "@/ui/terminal/Terminal";
import { BuildReport } from "./BuildReport";
import styles from "./emulator.module.css";
import { PinReadout } from "./PinReadout";
import { PhaseLine } from "./PhaseLine";
import { RunnerGate } from "./RunnerGate";
import { Diagnoses } from "@/features/diagnosis/Diagnoses";
import { I2cLog } from "./I2cLog";
import { hasJspi } from "./pi/jspi";
import { TimingToggle } from "./TimingToggle";
import { SourceEditor } from "./SourceEditor";
import { useEmulator } from "./use-emulator";
import { SpiParts, useSpiParts } from "./SpiParts";
import { SerialTerminal } from "./uart/SerialTerminal";
import { attachMonitor, useSerialMonitor } from "./uart/use-serial-monitor";
import { SensorSource } from "@/features/sensors/SensorSource";
import { manualBase } from "@/features/sensors/manual-base";
import { getBoard } from "@/platform/board-registry";
import { labHex } from "@/platform/lab-hex";
import { PowerMeter } from "./power/PowerMeter";

export interface EmulatorPanelProps {
  /** Board pack id (packs/boards/<id>). */
  readonly board: string;
  /** Lab id in the runner's catalogue (esp-labs lab, or ST-2x from the firmware handbook). */
  readonly lab: string;
  /** Called with each new session, before it boots: a widget subscribes to draw its own parts. */
  readonly onSession?: (adapter: EmulatorAdapter) => void;
}

/**
 * The emulated mode of a lab widget: edit the lab's code, compile it on the runner, run the
 * firmware in the board's emulator and watch its serial output and pins. Needs the runner.
 */
export function EmulatorPanel(props: EmulatorPanelProps) {
  // A Raspberry Pi's Python runs in this browser (Etapa 14.3): it needs no runner; nor an ESP32
  // sensor lab as WebAssembly (Etapa 17.5), whose reference driver ships with the guide.
  if (PYTHON_BOARDS.has(props.board) || wasmLabOf(props.lab)) return <Session {...props} />;
  const hex = labHex(props.board, props.lab);
  return (
    <RunnerGate without={hex ? <Session {...props} hex={hex} /> : undefined}>
      <Session {...props} />
    </RunnerGate>
  );
}

/** `hex`: there is no build server, so the lab's compiled program runs and its code is read only. */
function Session({ board, lab, onSession, hex }: EmulatorPanelProps & { readonly hex?: string }) {
  const { t } = useTranslation("emulator");
  const python = PYTHON_BOARDS.has(board);
  const wasm = wasmLabOf(lab);
  // Without JSPI (Safari) Python cannot pause for the page: the code is there to read and edit only.
  const noJspi = python && !hasJspi();
  // The code to edit: the runner's copy of the lab, or (a Pi) the handbook's, bundled with the
  // guide; an ESP32 sensor lab's block, bundled too (BLK-<block>).
  const runnerSource = useQuery({ ...labSourceQuery(board, lab), enabled: !python && !wasm && !hex });
  const bundledSource = useQuery({
    ...firmwareEnvQuery(lab),
    enabled: python || hex !== undefined,
    select: (doc) => ({
      files: Object.fromEntries(
        // Línea T: a lab with a program per board shows this one's (the Pi's is Python).
        doc.files.filter((f) => f.role === "lab" && !(python ? /\.(c|cpp|h)$/ : /\.py$/).test(f.path)).map((f) => [f.path.split("/").slice(1).join("/"), f.text]),
      ),
    }),
  });
  const blockSource = useQuery({
    ...firmwareEnvQuery(wasm ? wasmEnvOf(wasm) : ""),
    enabled: wasm !== undefined,
    select: (doc) => ({ files: wasm ? wasmLabFiles(wasm, doc.files) : {} }),
  });
  // Etapa 17.5: edited code needs the runner's wasi-sdk; without it (Lite) the code is read only.
  const health = useQuery({ ...runnerHealthQuery, enabled: wasm !== undefined });
  const canCompile = health.data?.docker != null && health.data.wasm === true;
  // Etapa 27: with the runner and its images, the same sensor lab can run as the whole firmware
  // in QEMU (ESP-IDF's i2c_master on the emulated controller) instead of WebAssembly.
  const [engine, setEngine] = useState<"wasm" | "qemu">("wasm");
  const canQemu = wasm !== undefined && !wasm.algorithm && health.data?.ok === true;
  const qemu = canQemu && engine === "qemu";
  const inBrowser = wasm !== undefined && !qemu;
  const source = python || hex ? bundledSource : wasm ? blockSource : runnerSource;
  const sensors = wasm ? wasm.sensors : (BOARD_I2C[board] ?? []);
  // The WebAssembly run has no GPIO: the board's buttons are not there.
  const inputs = wasm ? [] : (BOARD_INPUTS[board] ?? []);
  const [sensorValues, setSensorValues] = useState<Readonly<Record<string, number>>>(() =>
    Object.fromEntries(sensors.map((s) => [s.key, s.initial])),
  );
  const [edits, setEdits] = useState<Readonly<Record<string, string>>>({});
  const [chosen, setChosen] = useState<string | null>(null);
  const [pins, setPins] = useState<ReadonlyMap<string, PinState>>(new Map());
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const analog = wasm ? [] : (BOARD_ANALOG[board] ?? []);
  const [volts, setVolts] = useState<Readonly<Record<string, number>>>(() =>
    Object.fromEntries(analog.map((a) => [a.pin, a.initial])),
  );
  // Etapa 18.6 (D6): the sensors' times, real by default; and the run's I²C log.
  const [timing, setTiming] = useState<TimingMode>("real");
  const timingRef = useRef(timing);
  const [i2cLog, setI2cLog] = useState<I2cLogState>(EMPTY_I2C_LOG);
  // Etapa 18.9: the power meter's totals, from the engines in this browser (avr8js, wasm).
  const [power, setPower] = useState<PowerSnapshot | null>(null);
  const mcu = getBoard(board)?.mcu;
  const logFrame = useRef(0);
  const term = useTerminalLog();
  const area = useRef<HTMLTextAreaElement>(null);
  const frame = useRef(0);
  const eol = SERIAL_EOL[board] ?? "\n";

  // Línea T, T3.3: the monitor opens at the speed of the lab's own program, not of the edited one.
  const monitor = useSerialMonitor(openedBaud(Object.values(source.data?.files ?? {})) ?? 115200);

  // Etapa 27.4: the display, the RC522 and the MCP3008 of the emulated ESP32-S3.
  const spiParts = useSpiParts(lab);
  const emulator = useEmulator(board, (adapter) => {
    term.clear();
    attachMonitor(monitor, adapter);
    spiParts.attach(adapter);
    setPins(new Map());
    setHeld(new Set());
    if (sensors.length > 0) adapter.setTiming(timingRef.current);
    // The log fills as fast as the bus runs: batches pile up and the list redraws once per frame.
    let log = EMPTY_I2C_LOG;
    setI2cLog(log);
    setPower(null);
    adapter.onPower(setPower);
    screenContext.publish("i2c", "");
    adapter.onI2cLog(({ entries, dropped }) => {
      log = appendI2cLog(log, entries, dropped);
      if (logFrame.current) return;
      logFrame.current = requestAnimationFrame(() => {
        logFrame.current = 0;
        setI2cLog(log);
        screenContext.publish("i2c", describeI2cLog(log));
      });
    });
    // The I²C sensors go on the bus before the program starts, at the sliders' values.
    for (const s of sensors) adapter.setI2c(s.model, s.address, { [s.value]: sensorValues[s.key] ?? s.initial });
    // A Pi's program reads the ADC from its first line: its voltages go in before it starts too.
    if (python) for (const [pin, v] of Object.entries(volts)) adapter.setInput(pin, v);
    // The slider keeps its place across runs: the new firmware starts reading where it was.
    adapter.onStatus((status) => {
      if (status.state === "running") for (const [pin, v] of Object.entries(volts)) adapter.setInput(pin, v);
    });
    let pending = "";
    // The assistant sees the last lines of the monitor (features/assistant/screen-context).
    const tail: string[] = [];
    screenContext.publish("serial", "");
    adapter.onSerial(({ text }) => {
      const { lines, pending: rest } = splitSerial(pending, monitor.hear(text));
      pending = rest;
      for (const line of lines) term.line(line, toneOf(line));
      if (lines.length > 0) {
        tail.push(...lines);
        tail.splice(0, Math.max(tail.length - 60, 0));
        screenContext.publish("serial", serialTail(tail));
      }
    });
    // Pins can change thousands of times a second: redraw at most once per frame.
    adapter.onPin(() => {
      if (frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        setPins(new Map(adapter.pins()));
      });
    });
    onSession?.(adapter);
  });

  // PhD Radrigan reacts to the build (Etapa 13.10): worried when it fails, pleased when it runs.
  const phaseKind = emulator.phase.kind;
  const lastPhase = useRef(phaseKind);
  useEffect(() => {
    const moment = momentOfBuild(lastPhase.current, phaseKind);
    lastPhase.current = phaseKind;
    if (moment) avatarMoments.play(moment);
  }, [phaseKind]);

  const failed = emulator.phase.kind === "build-failed" ? emulator.phase.build : null;
  usePublishScreen("build", failed ? describeBuild(failed.diagnostics, failed.log) : "");
  // The guided checks of the sensor labs see which times the run uses (a step about waiting
  // passes only with the real ones).
  usePublishScreen("timing", sensors.length > 0 ? timing : "");
  useEffect(
    () => () => {
      screenContext.publish("serial", "");
      screenContext.publish("i2c", "");
      cancelAnimationFrame(logFrame.current);
    },
    [],
  );

  // Línea T, T5: a chip the program spoke to while it was starting.
  const slowChips = diagnoseI2c(i2cLog.entries, (address) => sensors.find((s) => s.address === address)?.model.toUpperCase() ?? "");

  if (source.isPending) return <p role="status">{t("editor.loading")}</p>;
  if (source.isError) return <p role="alert">{t("editor.loadFailed")}</p>;

  const files = Object.keys(source.data.files);
  const file = chosen !== null && files.includes(chosen) ? chosen : (files[0] ?? "");
  const original = source.data.files;
  const textOf = (name: string) => edits[name] ?? original[name] ?? "";
  const edited = new Set(files.filter((name) => name in edits && edits[name] !== original[name]));
  const { phase } = emulator;
  const busy = phase.kind === "building" || phase.kind === "starting";
  const live = phase.kind === "running" || phase.kind === "starting";
  const build = "build" in phase ? phase.build : null;
  const download = hex ?? (build ? firmwareDownloadUrl(build) : null);

  function go(d: Diagnostic) {
    setChosen(d.file);
    // After the file switch renders: put the caret on the line the compiler pointed at.
    requestAnimationFrame(() => {
      const el = area.current;
      if (!el) return;
      const lines = el.value.split("\n");
      const start = lines.slice(0, Math.max(d.line - 1, 0)).reduce((n, l) => n + l.length + 1, 0);
      el.focus();
      el.setSelectionRange(start, start + (lines[d.line - 1]?.length ?? 0));
    });
  }

  const type = (line: string) => {
    term.line(line, "you");
    emulator.writeSerial(python ? `${line}${eol}` : monitor.say(`${line}${eol}`));
  };

  function toggle(pin: string, pressed: number, released: number) {
    const next = new Set(held);
    if (next.has(pin)) next.delete(pin);
    else next.add(pin);
    setHeld(next);
    emulator.setInput(pin, next.has(pin) ? pressed : released);
  }

  return (
    <div className={styles.panel}>
      {canQemu ? (
        <ChoiceGroup
          label={t("engine.label")}
          value={engine}
          onChange={(next) => {
            emulator.stop();
            setEngine(next);
          }}
          choices={[
            { key: "wasm", label: t("engine.wasm") },
            { key: "qemu", label: t("engine.qemu") },
          ]}
        />
      ) : null}
      {qemu ? (
        <div className={styles.notice} role="note">
          <p>
            <strong>{t("engine.qemuNote")}</strong>
          </p>
          <p>{t("engine.qemuExplain")}</p>
        </div>
      ) : wasm ? (
        <div className={styles.notice} role="note">
          <p>
            <strong>{t(wasm.algorithm ? "wasm.algorithmNote" : "wasm.note")}</strong>
          </p>
          <p>{t(wasm.algorithm ? "wasm.algorithmExplain" : "wasm.explain")}</p>
          {health.isPending ? null : canCompile ? null : <p>{t("wasm.lite")}</p>}
          {hasJspi() ? null : <p>{t("wasm.noJspi")}</p>}
        </div>
      ) : null}
      {noJspi ? (
        <p className={styles.notice} role="note">
          {t("pi.noJspi")}
        </p>
      ) : null}
      {hex ? (
        <p className={styles.notice} role="note">
          {t("run.lite")}
        </p>
      ) : null}
      <SourceEditor
        files={files}
        file={file}
        onFile={setChosen}
        text={textOf(file)}
        onText={(text) => setEdits({ ...edits, [file]: text })}
        edited={edited}
        area={area}
        readOnly={hex !== undefined || (inBrowser && !canCompile)}
      />
      <ButtonRow>
        <Button
          className={styles.primary}
          disabled={busy || noJspi}
          onClick={() =>
            void emulator.run(lab, Object.fromEntries(files.map((name) => [name, textOf(name)])), edited.size > 0, hex, { qemu })
          }
        >
          {python || inBrowser || hex
            ? phase.kind === "idle"
              ? t(python ? "run.startPython" : "run.startWasm")
              : t(python ? "run.againPython" : "run.againWasm")
            : phase.kind === "idle"
              ? t("run.start")
              : t("run.again")}
        </Button>
        <Button disabled={!live} onClick={emulator.stop}>
          {t("run.stop")}
        </Button>
        <Button disabled={phase.kind !== "running"} onClick={emulator.reset}>
          {t("run.reset")}
        </Button>
        <Button disabled={edited.size === 0 || busy} onClick={() => setEdits({})}>
          {t("editor.restore")}
        </Button>
        {download && build && (
          <a className={styles.download} href={download} download>
            {t("run.download", { format: build.format })}
          </a>
        )}
      </ButtonRow>

      {noJspi ? null : <PhaseLine phase={phase} python={python} wasm={inBrowser} />}
      {phase.kind === "running" && emulator.speed !== null && (
        <p className={styles.speed} data-slow={emulator.speed < 0.9 || undefined}>
          {t("speed", { ratio: emulator.speed.toFixed(1) })}
        </p>
      )}
      {build && (build.diagnostics.length > 0 || !build.ok) && <BuildReport build={build} onGo={go} />}

      {python ? (
        <Terminal log={term} title={t("terminalPython", { engine: BOARD_ENGINE[board] ?? board })} baud={null} onCommand={type} />
      ) : (
        <SerialTerminal
          log={term}
          title={t(inBrowser ? "terminalWasm" : "terminal", { engine: BOARD_ENGINE[board] ?? board })}
          monitor={monitor}
          capabilities={emulator.time.capabilities}
          onCommand={type}
        />
      )}

      <SpiParts parts={spiParts} running={phase.kind === "running"} board={board} />

      {inputs.length > 0 && (
        <ButtonRow aria-label={t("inputs.title")}>
          {inputs.map((input) => (
            <Button
              key={input.pin}
              pressed={held.has(input.pin)}
              disabled={phase.kind !== "running"}
              onClick={() => toggle(input.pin, input.pressed, input.released)}
            >
              {t(`inputs.${input.key}`)}
            </Button>
          ))}
        </ButtonRow>
      )}
      {analog.map((input) => (
        <label key={input.pin} className={styles.analog}>
          <span>{t(`analog.${input.key}`, { volts: (volts[input.pin] ?? input.initial).toFixed(2) })}</span>
          <input
            type="range"
            min={0}
            max={input.max}
            step={0.01}
            value={volts[input.pin] ?? input.initial}
            disabled={phase.kind !== "running"}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolts({ ...volts, [input.pin]: v });
              emulator.setInput(input.pin, v);
            }}
          />
        </label>
      ))}
      {sensors.map((s) => {
        const value = sensorValues[s.key] ?? s.initial;
        const slider = (
          <label key={s.key} className={styles.analog}>
            <span>{t(`i2c.${s.key}`, { value: value.toFixed(s.step < 0.1 ? 2 : 1) })}</span>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={value}
              disabled={phase.kind !== "running"}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSensorValues({ ...sensorValues, [s.key]: v });
                emulator.setI2c(s.model, s.address, { [s.value]: v });
              }}
            />
          </label>
        );
        // Etapa 17.4: a sensor with models can take its data from one instead of the slider.
        if (!isModelledSensor(s.model)) return slider;
        const sensor = s.model;
        return (
          <SensorSource
            key={s.key}
            sensor={sensor}
            label={t(`i2cName.${s.key}`)}
            manual={slider}
            base={manualBase(sensor, s.value, value)}
            onReading={(reading, calibration) =>
              emulator.setI2c(s.model, s.address, readingValues(sensor, reading), {
                raw: calibration ? reading.raw : null,
                ...(calibration ? { calibration } : {}),
              })
            }
            onManual={() => emulator.setI2c(s.model, s.address, { [s.value]: value }, { raw: null })}
          />
        );
      })}
      {sensors.length > 0 ? (
        <>
          <TimingToggle
            mode={timing}
            onMode={(mode) => {
              setTiming(mode);
              timingRef.current = mode;
              emulator.setTiming(mode);
            }}
          />
          <Diagnoses list={slowChips} />
          {phase.kind === "idle" ? null : (
            <I2cLog log={i2cLog} names={Object.fromEntries(sensors.map((s) => [s.address, s.model.toUpperCase()]))} />
          )}
        </>
      ) : null}
      {power && mcu ? (
        <Suspense fallback={null}>
          <PowerMeter mcu={mcu} snapshot={power} timing={sensors.length > 0 ? timing : null} />
        </Suspense>
      ) : null}
      <PinReadout pins={pins} />
      {phase.kind === "running" && (
        <details className={styles.peripherals}>
          <summary>{t("peripherals.title")}</summary>
          <ul>
            {Object.entries(phase.peripherals).map(([name, support]) => (
              <li key={name} data-support={support}>
                <span className={styles.mono}>{name}</span> {t(`peripherals.${support}`)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
