import { I2C_MODELS, type I2cModelName } from "@firmlab/sim-core/sensors";
import type { Playback } from "@firmlab/sim-core";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import { generateProject } from "@/domain/codegen/generate";
import { ESP32_RUNS, PROJECT_LAB, qemuLimits, readsAdc, runnerFiles } from "@/domain/codegen/runner";
import type { ProjectState } from "@/domain/integration";
import { loadSources } from "@/platform/codegen-sources";
import { catalog } from "@/platform/module-registry";
import { settingsStore, useSettings } from "@/features/settings/settings-store";
import { RunTime } from "@/features/emulator/RunTime";
import { useEmulator } from "@/features/emulator/use-emulator";
import { useLiveView } from "@/features/emulator/use-live-view";
import { DEFAULT_LEDS } from "@/domain/project-wiring";
import { deviceOf, lightVolts, liveOf, type WiredPart } from "@/domain/parts/live";
import { sceneParts, Shafts } from "@/domain/parts/scene-live";
import { useLoads, useOff, useShafts } from "@/features/parts/sim/use-shafts";
import { PartLiveView } from "@/features/parts/sim/PartLiveView";
import { motorFacts } from "@/domain/facts";
import { usePublishFacts } from "@/features/assistant/screen-context";
import { useModuleText } from "../module-text";
import { splitSerial, toneOf } from "@/domain/emulator/serial-lines";
import { openedBaud } from "@/domain/emulator/serial-monitor";
import { uartPlans } from "@/domain/connections/uart-links";
import { SerialTerminal } from "@/features/emulator/uart/SerialTerminal";
import { attachMonitor, useSerialMonitor } from "@/features/emulator/uart/use-serial-monitor";
import { Terminal, useTerminalLog } from "@/ui/terminal/Terminal";
import { projectLive } from "./project-live";
import { UartHub } from "./uart-hub";
import { UartLinks } from "./UartLinks";
import styles from "./Views.module.css";

// Etapa 20.5/20.6: a board of the project runs here, in its emulator, with the project's program:
// the student's code for that board if there is some, else the generated one (Etapa 20.4). Its
// pins and I²C transactions go to the project's live state, which the schematic and the 3D view
// draw. The Pi runs in Pyodide; the Uno (avr8js) and the NUCLEO (Renode) are built by the runner
// first. Línea T, T2.7: the ESP32-S3's sketch of Arduino-ESP32 too, and it runs in QEMU, which has no
// Wi-Fi or BLE: what the project uses of those is said before compiling. A project in ESP-IDF
// does not run here (the course server does not build it): the page offers the change of framework.

const STARTING: Readonly<Record<string, Record<string, number>>> = {
  bme688: { celsius: 22.5, hpa: 1013.25, rh: 45 },
  bme280: { celsius: 22.5, hpa: 1013.25, rh: 45 },
  tmp102: { celsius: 22.5 },
};

export const runsHere = (board: Board | undefined): boolean =>
  !!board && (board.toolchains.includes("raspberry-pi-os") || board.id === "arduino-uno-r3" || board.id === "nucleo-g474re" || ESP32_RUNS.has(board.id));

// The terminal's and the parts' texts load here too: loading them once the program runs would suspend
// this page in the middle of the run (and React's development mode then closes the session).
function BoardRun(props: { readonly hex?: string; readonly name: string; readonly state: ProjectState; readonly board: Board; readonly hub: UartHub }) {
  const { t, i18n } = useTranslation(["integration", "emulator", "parts"]);
  const moduleText = useModuleText();
  const { board, state, hub } = props;
  const python = board.toolchains.includes("raspberry-pi-os");
  const [error, setError] = useState<string | null>(null);
  // Etapa 23.4: the parts with a behaviour model, drawn live under the board while it runs; on the
  // Uno the HC-SR04, the keypad and the strip run next to the CPU (avr8js), with their controls.
  const wired: WiredPart[] = sceneParts(state.parts ?? [], board.id, catalog.module).filter((p) => p.module.simulation.part !== undefined || p.module.simulation.run !== undefined || p.module.source !== undefined);
  // Línea P, P2: QEMU has the catalogue's devices that live on its pins and its bus; the Uno, all of them.
  const devices = (w: WiredPart) => board.id === "arduino-uno-r3" || ((board.id === "esp32-s3-devkitc1" || board.id === "esp32-s3-wroom-1") && w.module.simulation.run !== undefined && w.module.simulation.engines.includes("qemu-esp32s3"));
  const [deviceKnobs, setDeviceKnobs] = useState<Readonly<Record<string, Readonly<Record<string, number>>>>>({});
  const [cm, setCm] = useState<Readonly<Record<string, number>>>({});
  const [lux, setLux] = useState<Readonly<Record<string, number>>>({});
  const vcc = board.logicVolts ?? 5;
  // C3.1: a potentiometer's wiper, in volts (the Pi has no analog input).
  const knobs = python ? [] : (state.parts ?? []).flatMap((p) => (p.board === board.id && p.module === "potentiometer" && p.pins["WIPER"] ? [{ id: p.id, pin: p.pins["WIPER"] }] : []));
  const [volts, setVolts] = useState<Readonly<Record<string, number>>>({});
  // Línea T, T3.5: what the board says, and the boards wired to its serial port.
  const term = useTerminalLog();
  const monitor = useSerialMonitor(115200);
  const session = useRef<Playback | null>(null);
  const offNow = useRef<ReadonlySet<string>>(new Set());
  const emulator = useEmulator(board.id, (adapter) => {
    projectLive.clear(board.id);
    term.clear();
    attachMonitor(monitor, adapter);
    if (session.current) hub.start(board.id, { adapter, playback: session.current });
    let pending = "";
    adapter.onSerial(({ text }) => {
      const { lines, pending: rest } = splitSerial(pending, python ? text : monitor.hear(text));
      pending = rest;
      for (const line of lines) term.line(line, toneOf(line));
    });
    for (const w of wired) {
      const part = state.parts?.find((p) => p.id === w.id);
      const dev = devices(w) ? deviceOf(w, part?.options?.leds ?? DEFAULT_LEDS) : null;
      if (dev) {
        adapter.addDevice(w.id, dev.model, dev.pins, dev.options);
        if (dev.model === "stepper" && w.holder) adapter.deviceInput(w.id, { power: offNow.current.has(w.holder) ? 0 : 1 });
        const set = deviceKnobs[w.id];
        if (set) adapter.deviceInput(w.id, { ...set });
        if (dev.model === "hc-sr04") adapter.deviceInput(w.id, { cm: cm[w.id] ?? 100 });
      }
    }
    adapter.onStatus((st) => {
      if (st.state !== "running") return;
      for (const w of wired) if (w.module.simulation.part === "ldr" && w.pins["DIVIDER"]) adapter.setInput(w.pins["DIVIDER"], lightVolts(lux[w.id] ?? 100, vcc));
      for (const k of knobs) adapter.setInput(k.pin, volts[k.id] ?? vcc / 2);
    });
    for (const part of (state.parts ?? []).filter((p) => p.board === board.id && p.address !== undefined)) {
      // A part that runs as a device is on the bus already.
      const model = (I2C_MODELS as readonly string[]).includes(part.module) && !catalog.module(part.module)?.simulation.run ? (part.module as I2cModelName) : null;
      if (model && part.address !== undefined) adapter.setI2c(model, part.address, STARTING[model] ?? {});
    }
    adapter.onI2cLog(({ entries }) => {
      const last = entries[entries.length - 1];
      if (last) projectLive.i2cEntry(board.id, last);
    });
  });
  // Línea T, T1.5: what the views draw comes from the run's recording, at the instant looked at.
  const { playback } = emulator.time;
  const servoKey = wired.flatMap((w) => (w.module.simulation.part === "servo" && w.pins["SIGNAL"] ? [w.pins["SIGNAL"]] : [])).join(" ");
  const servoPins = useMemo(() => servoKey.split(" ").filter(Boolean), [servoKey]);
  const view = useLiveView(playback, servoPins);
  const { pins, devices: deviceStates, angles } = view;
  const shafts = useMemo(() => new Shafts(playback), [playback]);
  const loads = useLoads(shafts);
  useEffect(() => projectLive.setLoads(loads), [loads]);
  const off = useOff(shafts);
  useEffect(() => {
    offNow.current = off;
    projectLive.setOff(off);
  }, [off]);
  /** T2b.3: a battery holder's switch: the motors it feeds gain or lose their supply. */
  const flip = (holder: string) => {
    const on = off.has(holder);
    shafts.setPower(holder, on);
    for (const w of wired) if (w.holder === holder && w.module.simulation.part === "stepper") emulator.deviceInput(w.id, { power: on ? 1 : 0 });
  };
  const shaftNow = useShafts(playback, shafts, wired);
  usePublishFacts([...shaftNow.values()].map(motorFacts).join("\n"));
  useEffect(() => {
    if (pins.size) projectLive.setView(board.id, view);
  }, [board.id, pins, view]);
  useEffect(() => {
    projectLive.setRun(board.id, { playback, shafts });
    return () => {
      projectLive.setRun(board.id, null);
      projectLive.clear(board.id);
    };
  }, [board.id, playback, shafts]);
  const phase = emulator.phase.kind;
  const oldImage = emulator.phase.kind === "running" && emulator.phase.peripherals["adc"] === "missing" && readsAdc(state, board.id, catalog.module);
  useEffect(() => {
    session.current = playback;
  }, [playback]);
  useEffect(() => {
    if (phase !== "running" && phase !== "starting") hub.stop(board.id);
  }, [phase, hub, board.id]);
  useEffect(() => () => hub.stop(board.id), [hub, board.id]);
  const type = (line: string) => {
    term.line(line, "you");
    emulator.writeSerial(python ? `${line}\n` : monitor.say(`${line}\n`));
  };
  const running = phase === "running" || phase === "starting" || phase === "building";

  const esp32 = ESP32_RUNS.has(board.id);
  const { projectFrameworks } = useSettings();
  const idf = esp32 && projectFrameworks[board.id] !== "esp32-arduino";
  const limits = useMemo(() => (esp32 && !idf ? qemuLimits(state, board.id, catalog.module) : []), [esp32, idf, state, board.id]);

  const start = async () => {
    setError(null);
    const sources = await loadSources();
    const result = generateProject(state, catalog, sources, { name: props.name, moduleText: (m) => moduleText.name(m.id), ...(esp32 ? { frameworks: { [board.id]: "esp32-arduino" as const } } : {}) });
    if (!result.ok) {
      setError(t("run.blocked"));
      return;
    }
    const gen = result.boards.find((b) => b.board === board.id);
    if (!gen) return;
    const own = state.code?.[board.id]?.trim();
    if (python) {
      const files = Object.fromEntries(Object.entries(gen.files).filter(([f]) => f.endsWith(".py")));
      void emulator.run("project", own ? { ...files, "main.py": own } : files);
      return;
    }
    const files = runnerFiles(gen);
    if (!files) return;
    const main = board.id === "nucleo-g474re" ? "project.c" : "main.cpp";
    monitor.preset(openedBaud([own ?? "", ...Object.values(files)]) ?? 115200);
    void emulator.run(PROJECT_LAB, own ? { ...files, [main]: own } : files, true, props.hex);
  };

  if (idf)
    return (
      <li className={styles.run}>
        <span>{board.display.short}</span>
        <span className={styles.muted}>{t("run.idf")}</span>
        <button type="button" onClick={() => settingsStore.change("projectFrameworks", { ...settingsStore.get().projectFrameworks, [board.id]: "esp32-arduino" })}>
          {t("run.toArduino")}
        </button>
      </li>
    );
  return (
    <li className={styles.run}>
      <span>{board.display.short}</span>
      <button type="button" onClick={() => (running ? emulator.stop() : void start())}>
        {running ? t("run.stop") : t("run.start")}
      </button>
      <span role="status" className={styles.muted}>
        {error ?? t(`run.phase.${phase}`, { defaultValue: phase })}
        {phase === "build-failed" ? ` · ${t("run.buildFailed")}` : ""}
      </span>
      {limits.length ? (
        <div className={styles.runLimits}>
          <p>{t("run.limits.title")}</p>
          <ul>
            {limits.map((l) => (
              <li key={JSON.stringify(l)}>
                {l.kind === "code" ? t(`run.limits.code.${l.uses}`) : l.kind === "radio" ? t("run.limits.radio") : t(`run.limits.${l.kind}`, { part: moduleText.name(state.parts?.find((p) => p.id === l.part)?.module ?? l.part) })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {oldImage ? (
        <p role="alert" className={styles.runLimits}>
          {t("run.limits.oldImage")}
        </p>
      ) : null}
      <RunTime emulator={emulator} />
      {phase === "running" || phase === "stopped" ? (
        <details className={styles.runMonitor}>
          <summary>{t("run.monitor", { board: board.display.short })}</summary>
          {python ? (
            <Terminal log={term} title={board.display.short} baud={null} height={160} onCommand={type} />
          ) : (
            <SerialTerminal simple log={term} title={board.display.short} monitor={monitor} capabilities={emulator.time.capabilities} onCommand={type} />
          )}
        </details>
      ) : null}
      {running
        ? knobs.map((k) => (
            <label key={k.id} className={styles.runKnob}>
              <span>{t("run.knob", { part: moduleText.name("potentiometer"), id: k.id, volts: (volts[k.id] ?? vcc / 2).toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}</span>
              <input
                type="range"
                min={0}
                max={vcc}
                step={0.01}
                value={volts[k.id] ?? vcc / 2}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolts((all) => ({ ...all, [k.id]: v }));
                  emulator.setInput(k.pin, v);
                }}
              />
            </label>
          ))
        : null}
      {running && wired.length ? (
        <div className={styles.runParts}>
          {wired.map((w) => (
            <PartLiveView
              key={w.id}
              live={liveOf(w, pins, deviceStates.get(w.id) ?? null, angles.get(w.pins["SIGNAL"] ?? "") ?? null, off)}
              name={moduleText.name(w.module.id)}
              shaft={shaftNow.get(w.id)}
              controls={{
                onSwitch: () => flip(w.id),
                load: loads.get(w.id) ?? 0,
                onLoad: (v) => shafts.setLoad(w.id, v),
                cm: cm[w.id] ?? 100,
                onCm: (v) => {
                  setCm((c) => ({ ...c, [w.id]: v }));
                  emulator.deviceInput(w.id, { cm: v });
                },
                lux: lux[w.id] ?? 100,
                vcc,
                onLux: (v) => {
                  setLux((l) => ({ ...l, [w.id]: v }));
                  if (w.pins["DIVIDER"]) emulator.setInput(w.pins["DIVIDER"], lightVolts(v, vcc));
                },
                knobs: deviceKnobs[w.id],
                onKnob: (id, v) => {
                  setDeviceKnobs((all) => ({ ...all, [w.id]: { ...all[w.id], [id]: v } }));
                  emulator.deviceInput(w.id, { [id]: v });
                },
                onKey: (i) => emulator.deviceInput(w.id, { key: i }),
              }}
            />
          ))}
        </div>
      ) : null}
    </li>
  );
}

/** `hex`: the Uno's program already compiled, for a guide with no build server (the labs of T6). */
export function ProjectRun(props: { readonly hex?: string; readonly name: string; readonly state: ProjectState; readonly boards: readonly Board[] }) {
  const { t } = useTranslation("integration");
  const here = props.boards.filter(runsHere);
  const elsewhere = props.boards.filter((b) => !runsHere(b));
  const [hub] = useState(() => new UartHub());
  const { state } = props;
  const plans = useMemo(() => uartPlans(state, catalog), [state]);
  const nameOf = (id: string) => props.boards.find((b) => b.id === id)?.display.short ?? id;
  return (
    <div className={styles.runPanel}>
      <ul className={styles.runs}>
        {here.map((b) => (
          <BoardRun key={b.id} hex={b.id === "arduino-uno-r3" ? props.hex : undefined} name={props.name} state={props.state} board={b} hub={hub} />
        ))}
      </ul>
      <UartLinks hub={hub} plans={plans} nameOf={nameOf} />
      {elsewhere.length ? <p className={styles.muted}>{t("run.elsewhere", { boards: elsewhere.map((b) => b.display.short).join(", ") })}</p> : null}
    </div>
  );
}
