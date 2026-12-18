import type { EmulatorAdapter, PinState } from "@firmlab/sim-core";
import { type DeviceState, servoFromPin } from "@firmlab/sim-core/parts";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { alarmNotice, beamLux, DOOR_PIN, OBJECT_LABS, radarCm, radarPoint } from "@/content/object-labs";
import { deviceOf, lightVolts, liveOf, type WiredPart } from "@/domain/parts/live";
import { LazyEmulatorPanel } from "@/features/emulator/RunMode";
import { PartLiveView } from "@/features/parts/sim/PartLiveView";
import { useModuleText } from "@/features/integration/module-text";
import { catalog } from "@/platform/module-registry";
import type { WidgetProps } from "@/widgets/types";
import { RadarView } from "./RadarView";
import styles from "./UnoParts.module.css";

const BOARD = "arduino-uno-r3";
const VCC = 5;
const SERVO_PIN = "PB1";

/**
 * Etapa 23.6: the project labs' preview. The lab's code is built on the runner and runs in avr8js,
 * as in the other Uno labs; its parts run next to the CPU (the HC-SR04, the keypad and the strip as
 * devices on their pins) and are drawn live, with their controls. Some labs add a scene: the
 * radar's targets, the lamp the follower looks for, the door and the gateway of the alarm.
 */
export function UnoPartsPreview({ lesson }: WidgetProps) {
  const { t } = useTranslation("parts");
  const moduleText = useModuleText();
  const lab = OBJECT_LABS[lesson.id];
  const wired: WiredPart[] = (lab?.parts ?? []).flatMap((p) => {
    const module = catalog.module(p.module);
    return module ? [{ id: p.id, module, pins: p.pins }] : [];
  });
  const scene = lab?.scene;
  const adapter = useRef<EmulatorAdapter | null>(null);
  // Read by the emulator's callbacks, which outlive a render: refs, set by the controls.
  const box = useRef(35);
  const lamp = useRef(120);
  const door = useRef(false);
  const lux = useRef<Record<string, number>>({});
  const sonarCm = useRef(100);
  const [pins, setPins] = useState<ReadonlyMap<string, PinState>>(new Map());
  const [devices, setDevices] = useState<ReadonlyMap<string, DeviceState>>(new Map());
  const [angle, setAngle] = useState<number | null>(null);
  const [controls, setControls] = useState({ cm: 100, box: 35, lamp: 120, door: false, lux: {} as Record<string, number> });
  const [points, setPoints] = useState<ReadonlyMap<number, number>>(new Map());
  const [notices, setNotices] = useState<readonly { t: number; topic: string; message: string }[]>([]);

  if (!lab) return null;

  const applyLight = (a: EmulatorAdapter, servo: number | null) => {
    for (const w of wired) {
      if (w.module.simulation.part !== "ldr" || !w.pins["DIVIDER"]) continue;
      const aim = (servo ?? 90) + (w.id === "left" ? 20 : w.id === "right" ? -20 : 0);
      const l = scene === "light" ? beamLux(aim, lamp.current) : (lux.current[w.id] ?? 100);
      a.setInput(w.pins["DIVIDER"], lightVolts(l, VCC));
    }
  };

  const onSession = (a: EmulatorAdapter) => {
    adapter.current = a;
    setPins(new Map());
    setDevices(new Map());
    setAngle(null);
    setPoints(new Map());
    setNotices([]);
    for (const w of wired) {
      const dev = deviceOf(w, 8);
      if (!dev) continue;
      a.addDevice(w.id, dev.model, dev.pins, dev.options);
      if (dev.model === "hc-sr04") a.deviceInput(w.id, { cm: scene === "radar" ? radarCm(0, box.current) : sonarCm.current });
    }
    a.onDevice((e) => setDevices((m) => new Map(m).set(e.id, e.state)));
    let servoAt: number | null = null;
    a.onStatus((st) => {
      if (st.state !== "running") return;
      applyLight(a, servoAt);
      if (scene === "alarm") a.setInput(DOOR_PIN, door.current ? 1 : 0);
    });
    a.onPin(() => {
      const now = new Map(a.pins());
      setPins(now);
      const s = servoFromPin(now.get(SERVO_PIN), servoAt).angle;
      if (s === null || s === servoAt) return;
      servoAt = s;
      setAngle(s);
      if (scene === "radar") a.deviceInput("sonar", { cm: radarCm(Math.round(s), box.current) });
      if (scene === "light") applyLight(a, s);
    });
    let pending = "";
    a.onSerial(({ text }) => {
      const lines = (pending + text).split(/\r?\n/);
      pending = lines.pop() ?? "";
      for (const line of lines) {
        const p = scene === "radar" ? radarPoint(line) : null;
        if (p) setPoints((m) => new Map(m).set(p.angle, p.cm));
        const n = scene === "alarm" ? alarmNotice(line) : null;
        if (n) setNotices((list) => [{ t: Date.now(), ...n }, ...list].slice(0, 5));
      }
    });
  };

  const setControl = (change: Partial<typeof controls>) => setControls((c) => ({ ...c, ...change }));

  return (
    <div className={styles.wrap}>
      <LazyEmulatorPanel board={BOARD} lab={lesson.id} onSession={onSession} />
      <div className={styles.parts}>
        {wired.map((w) => (
          <PartLiveView
            key={w.id}
            live={liveOf(w, pins, devices.get(w.id) ?? null, w.module.simulation.part === "servo" ? angle : null)}
            name={`${moduleText.name(w.module.id)}${w.id === "left" || w.id === "right" ? ` (${t(`objects.${w.id}`)})` : ""}`}
            controls={{
              ...(scene === "radar" || scene === "light"
                ? {}
                : {
                    cm: controls.cm,
                    onCm: (v: number) => {
                      sonarCm.current = v;
                      setControl({ cm: v });
                      adapter.current?.deviceInput(w.id, { cm: v });
                    },
                    lux: controls.lux[w.id] ?? 100,
                    onLux: (v: number) => {
                      lux.current = { ...lux.current, [w.id]: v };
                      setControl({ lux: lux.current });
                      if (w.pins["DIVIDER"]) adapter.current?.setInput(w.pins["DIVIDER"], lightVolts(v, VCC));
                    },
                  }),
              vcc: VCC,
              onKey: (i: number) => adapter.current?.deviceInput(w.id, { key: i }),
            }}
          />
        ))}
      </div>
      {scene === "radar" ? (
        <div className={styles.scene}>
          <RadarView points={points} angle={angle} />
          <label className={styles.slider}>
            <span>{t("objects.box")}</span>
            <input
              type="range"
              min={10}
              max={140}
              step={5}
              value={controls.box}
              onChange={(e) => {
                box.current = Number(e.target.value);
                setControl({ box: box.current });
              }}
            />
            <output>{t("objects.cm", { cm: controls.box })}</output>
          </label>
        </div>
      ) : null}
      {scene === "light" ? (
        <div className={styles.scene}>
          <label className={styles.slider}>
            <span>{t("objects.lamp")}</span>
            <input
              type="range"
              min={0}
              max={180}
              step={5}
              value={controls.lamp}
              onChange={(e) => {
                lamp.current = Number(e.target.value);
                setControl({ lamp: lamp.current });
                if (adapter.current) applyLight(adapter.current, angle);
              }}
            />
            <output>{t("objects.deg", { deg: controls.lamp })}</output>
          </label>
        </div>
      ) : null}
      {scene === "alarm" ? (
        <div className={styles.scene}>
          <button
            type="button"
            className={styles.door}
            aria-pressed={controls.door}
            onClick={() => {
              door.current = !door.current;
              setControl({ door: door.current });
              adapter.current?.setInput(DOOR_PIN, door.current ? 1 : 0);
            }}
          >
            {controls.door ? t("objects.closeDoor") : t("objects.openDoor")}
          </button>
          <div className={styles.gateway}>
            <h4>{t("objects.gateway")}</h4>
            {notices.length ? (
              <ol>
                {notices.map((n, i) => (
                  <li key={`${n.t}-${i}`}>
                    <code>{n.topic}</code> {n.message}
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.muted}>{t("objects.noNotice")}</p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
