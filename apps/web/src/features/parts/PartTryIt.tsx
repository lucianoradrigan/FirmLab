import type { ModulePack } from "@firmlab/pack-schema/module";
import type { PinState } from "@firmlab/sim-core";
import { type DeviceState, servoFromPin } from "@firmlab/sim-core/parts";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { blockOf } from "@/domain/power/blocks";
import { splitSerial, toneOf } from "@/domain/emulator/serial-lines";
import { deviceOf, EXAMPLE_PINS, lightVolts, liveOf, type WiredPart } from "@/domain/parts/live";
import { useEmulator } from "@/features/emulator/use-emulator";
import { SerialTerminal } from "@/features/emulator/uart/SerialTerminal";
import { attachMonitor, useSerialMonitor } from "@/features/emulator/uart/use-serial-monitor";
import { getBoard } from "@/platform/board-registry";
import { exampleHex, loadExample } from "@/platform/part-examples";
import { useActiveBoard } from "@/platform/board-store";
import { Button, ButtonRow } from "@/ui/Button";
import { Terminal, useTerminalLog } from "@/ui/terminal/Terminal";
import styles from "./PartPage.module.css";
import { PartLiveView } from "./sim/PartLiveView";

// Etapa 23.3: «Pruébalo». The part's example runs here, in the browser: the Uno's compiled .hex
// in avr8js (with the part's model next to the CPU when it needs one), or the Pi's Python in
// Pyodide when gpiozero simulates the part. Another active board gets the Uno's, and is told why.

const DEVICE_ID = "part";

/** The boards this part's example runs on in the browser, Uno first. */
export function tryBoards(module: ModulePack): string[] {
  const out: string[] = [];
  if (exampleHex(module.id) && module.simulation.engines.includes("avr8js")) out.push("arduino-uno-r3");
  if (EXAMPLE_PINS["raspberry-pi-5"]?.[module.id] && module.simulation.engines.includes("python-mock")) out.push("raspberry-pi-5");
  return out;
}

export function PartTryIt({ module, name }: { readonly module: ModulePack; readonly name: string }) {
  const { t } = useTranslation("parts");
  const active = useActiveBoard();
  const boards = tryBoards(module);
  const activeRuns = boards.includes(active.id) || (active.id.startsWith("raspberry-pi") && boards.includes("raspberry-pi-5"));
  const [board, setBoard] = useState(() => (activeRuns ? (active.id.startsWith("raspberry-pi") ? "raspberry-pi-5" : active.id) : (boards[0] ?? "")));
  if (boards.length === 0) return <p className={styles.note}>{t(blockOf(module.id) ? "try.power" : module.source ? "try.source" : "try.none")}</p>;
  return (
    <div className={styles.try}>
      {!activeRuns && <p className={styles.note}>{t("try.other", { board: active.display.short, run: getBoard(board)?.display.short ?? board })}</p>}
      {boards.length > 1 && (
        <ButtonRow aria-label={t("try.board")}>
          {boards.map((b) => (
            <Button key={b} pressed={b === board} onClick={() => setBoard(b)}>
              {getBoard(b)?.display.short ?? b}
            </Button>
          ))}
        </ButtonRow>
      )}
      <Session key={board} module={module} name={name} board={board} />
    </div>
  );
}

function Session({ module, name, board }: { readonly module: ModulePack; readonly name: string; readonly board: string }) {
  const { t } = useTranslation("parts");
  const term = useTerminalLog();
  const wired: WiredPart = { id: DEVICE_ID, module, pins: EXAMPLE_PINS[board]?.[module.id] ?? {} };
  const vcc = getBoard(board)?.logicVolts ?? 5;
  const [pins, setPins] = useState<ReadonlyMap<string, PinState>>(new Map());
  const [device, setDevice] = useState<DeviceState | null>(null);
  const [cm, setCm] = useState(100);
  const [lux, setLux] = useState(100);
  // A servo holds its angle without a signal: the last one it reached.
  const [lastAngle, setLastAngle] = useState<number | null>(null);
  const [knobs, setKnobs] = useState<Readonly<Record<string, number>>>({});
  const frame = useRef(0);
  const python = board.startsWith("raspberry-pi");
  const lightPin = module.simulation.part === "ldr" ? wired.pins["DIVIDER"] : undefined;

  // The parts' examples open the port at 115200 (Línea T, T3.3).
  const monitor = useSerialMonitor(115200);
  const emulator = useEmulator(board, (adapter) => {
    term.clear();
    attachMonitor(monitor, adapter);
    setPins(new Map());
    setDevice(null);
    setLastAngle(null);
    const dev = deviceOf(wired);
    if (dev) {
      adapter.addDevice(DEVICE_ID, dev.model, dev.pins, dev.options);
      if (Object.keys(knobs).length) adapter.deviceInput(DEVICE_ID, { ...knobs });
      if (dev.model === "hc-sr04") adapter.deviceInput(DEVICE_ID, { cm });
    }
    adapter.onDevice((e) => e.id === DEVICE_ID && setDevice(e.state));
    adapter.onStatus((s) => {
      if (s.state === "running" && lightPin) adapter.setInput(lightPin, lightVolts(lux, vcc));
    });
    if (python && lightPin) adapter.setInput(lightPin, lightVolts(lux, vcc));
    let pending = "";
    adapter.onSerial(({ text }) => {
      const { lines, pending: rest } = splitSerial(pending, python ? text : monitor.hear(text));
      pending = rest;
      for (const line of lines) term.line(line, toneOf(line));
    });
    adapter.onPin(() => {
      if (frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        const next = new Map(adapter.pins());
        setPins(next);
        const servoPin = module.simulation.part === "servo" ? wired.pins["SIGNAL"] : undefined;
        if (servoPin) setLastAngle((prev) => servoFromPin(next.get(servoPin), prev).angle ?? prev);
      });
    });
  });

  const start = async () => {
    if (python) {
      const source = await loadExample(module.id, "rpi-python");
      if (source) void emulator.run(`PART-${module.id}`, { "main.py": source });
      return;
    }
    const hex = exampleHex(module.id);
    if (hex) void emulator.run(`PART-${module.id}`, {}, false, new URL(hex, document.baseURI).href);
  };
  const phase = emulator.phase.kind;
  const running = phase === "running" || phase === "starting" || phase === "building";
  const live = liveOf(wired, pins, device, lastAngle);

  return (
    <div className={styles.session}>
      <ButtonRow aria-label={t("try.controls")}>
        <Button onClick={() => (running ? emulator.stop() : void start())}>{running ? t("try.stop") : t("try.run")}</Button>
        <Button disabled={!running} onClick={() => emulator.reset()}>
          {t("try.reset")}
        </Button>
      </ButtonRow>
      <p className={styles.status} role="status">
        {t(`try.phase.${phase === "build-failed" ? "buildFailed" : phase === "failed" ? "error" : phase}`, { reason: "reason" in emulator.phase ? emulator.phase.reason : "" })}
      </p>
      <div className={styles.sessionGrid}>
        <PartLiveView
          live={live}
          name={name}
          controls={{
            cm,
            onCm: (v) => {
              setCm(v);
              emulator.deviceInput(DEVICE_ID, { cm: v });
            },
            lux,
            vcc,
            onLux: (v) => {
              setLux(v);
              if (lightPin) emulator.setInput(lightPin, lightVolts(v, vcc));
            },
            knobs,
            onKnob: (id, v) => {
              setKnobs((all) => ({ ...all, [id]: v }));
              emulator.deviceInput(DEVICE_ID, { [id]: v });
            },
            onKey: (i) => emulator.deviceInput(DEVICE_ID, { key: i }),
          }}
        />
        {python ? (
          <Terminal log={term} title={t("try.terminalPython")} baud={null} onCommand={(line) => emulator.writeSerial(`${line}\n`)} />
        ) : (
          <SerialTerminal
            log={term}
            title={t("try.terminal")}
            monitor={monitor}
            capabilities={emulator.time.capabilities}
            onCommand={(line) => emulator.writeSerial(monitor.say(`${line}\n`))}
          />
        )}
      </div>
    </div>
  );
}
