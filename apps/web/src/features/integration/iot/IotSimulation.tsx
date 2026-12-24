import type { SensorModelEngine } from "@firmlab/sim-core/sensors";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { networkDiagnoses } from "@/domain/diagnosis";
import type { IotState } from "@/domain/iot";
import { AP, byDistance } from "@/domain/iot-radio";
import { BLE_CONN_INTERVAL_MS, GOOD_LINK, IotNetwork, type LogEntry } from "@/domain/iot-sim";
import type { LoadedSensorModel } from "@/platform/sensor-model-registry";
import { radioFacts } from "@/domain/facts";
import { usePublishFacts } from "@/features/assistant/screen-context";
import { Diagnoses } from "@/features/diagnosis/Diagnoses";
import { Icon } from "@/ui/Icon";
import shared from "../Integration.module.css";
import { FrameInspector } from "./FrameInspector";
import styles from "./Iot.module.css";
import { NodeSource, nodeSource } from "./NodeSource";
import { TelemetryChart } from "./TelemetryChart";
import { trafficOf } from "@/domain/schematic/live";
import { projectLive } from "../views/project-live";

/** How often the page advances the network's clock, and by how much at each speed. */
const STEP_MS = 250;
const SPEEDS = [1, 5, 20] as const;
const SHOWN = 40;

/**
 * The network running in this browser: start and pause, the speed, each link's loss, latency and
 * state, a configuration change for each sensor, the message log and the telemetry chart. The
 * ESP32s are behaviour models (iot-sim.ts), as the note says.
 */
/** The log line's text key: a configuration (or its acknowledgement) lost or sent again, a frame lost for a reason, a send callback. */
const LOST = { channel: "lostChannel", size: "lostSize", signal: "lostSignal", collision: "lostCollision", queue: "lostQueue", down: "lostDown" } as const;
function logKey(e: LogEntry) {
  const config = e.version !== undefined;
  if (e.kind === "lost" && config) return e.ack ? "ackLost" : "configLost";
  if (e.kind === "retry" && config) return e.ack ? "ackRetry" : "configRetry";
  if (e.kind === "radioRetry") return config ? "radioRetryConfig" : "radioRetry";
  if (e.kind === "lost" && e.reason) return LOST[e.reason];
  if (e.kind === "sendCb") return e.ok ? "sendCbOk" : "sendCbFail";
  return e.kind;
}

export function IotSimulation({ iot, live = true }: { readonly iot: IotState; /** Whether the project's schematic shows its messages. */ readonly live?: boolean }) {
  const { t } = useTranslation("integration");
  const [net, setNet] = useState(() => new IotNetwork(iot));
  const [view, setView] = useState(() => net.view());
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [version, setVersion] = useState(2);
  const [interval, setInterval_] = useState(500);
  // Etapa 17.4: the nodes that publish from a sensor model, with its running engine.
  const [sources, setSources] = useState<Readonly<Record<string, { model: LoadedSensorModel; engine: SensorModelEngine }>>>({});
  const redraw = () => setView(net.view());

  // Línea T, T4.7: a station that moves goes on with the same run.
  useEffect(() => net.move(iot), [net, iot]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      net.tick(STEP_MS * speed);
      const v = net.view();
      setView(v);
      // Etapa 20.5/20.6: each node's message is a reading of its sensor, for the schematic and 3D.
      const wall = performance.now();
      if (live) projectLive.setTraffic(trafficOf(iot, v.log, (t) => wall - (v.now - t) / speed));
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [running, speed, net, iot, live]);

  const found = useMemo(() => networkDiagnoses(iot, view), [iot, view]);
  usePublishFacts(useMemo(() => radioFacts(iot, view), [iot, view]));
  const name = (id: string) => iot.nodes.find((n) => n.id === id)?.name ?? id;
  const sensors = iot.nodes.filter((n) => n.role === "sensor");
  const log = view.log.slice(-SHOWN).reverse();

  return (
    <div className={styles.sim}>
      <h4 className={styles.sub}>{t("iot.sim.title")}</h4>
      <p className={styles.note}>{t("iot.sim.note")}</p>
      <div className={styles.row}>
        <button type="button" className={shared.primary} onClick={() => setRunning((r) => !r)} aria-pressed={running}>
          <Icon name={running ? "pause" : "play"} size={16} /> {running ? t("iot.sim.pause") : t("iot.sim.start")}
        </button>
        <button
          type="button"
          className={shared.quiet}
          onClick={() => {
            setRunning(false);
            const fresh = new IotNetwork(iot);
            for (const [id, src] of Object.entries(sources)) {
              src.engine.reset();
              fresh.setSource(id, nodeSource(src.engine, src.model.model.sensor));
            }
            setNet(fresh);
            setView(fresh.view());
          }}
        >
          <Icon name="replay" size={16} /> {t("iot.sim.reset")}
        </button>
        <label className={shared.field}>
          <span>{t("iot.sim.speed")}</span>
          <select value={speed} onChange={(e) => setSpeed(SPEEDS.find((s) => s === Number(e.target.value)) ?? 1)}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                ×{s}
              </option>
            ))}
          </select>
        </label>
        <span className={shared.meta} role="timer">
          {t("iot.sim.clock", { s: (view.now / 1000).toFixed(1) })}
        </span>
      </div>

      <ul className={styles.list}>
        {iot.links.map((l, i) => {
          const c = view.conditions.get(l.id) ?? GOOD_LINK;
          const s = view.stats.get(l.id);
          return (
            <li key={l.id} className={styles.card}>
              <p className={styles.linkHead}>
                <strong>{t("iot.sim.link", { n: i + 1, from: name(l.from), to: name(l.to), protocol: t(`iot.protocols.${l.protocol}`) })}</strong>
                <span className={shared.meta}>{t("iot.sim.stats", { sent: s?.sent ?? 0, delivered: s?.delivered ?? 0, lost: s?.lost ?? 0, retries: s?.retries ?? 0 })}
                  {byDistance(l) ? ` · ${t("iot.sim.radioStats", { radio: s?.radioRetries ?? 0, ms: s?.delivered ? (s.tookMs / s.delivered).toFixed(1) : "—" })}` : ""}
                </span>
              </p>
              <div className={styles.row}>
                {byDistance(l) ? (
                  <p className={styles.note}>{t("iot.sim.byDistance")}</p>
                ) : (
                  <>
                <label className={shared.field}>
                  <span>{t("iot.sim.loss", { value: Math.round(c.loss * 100) })}</span>
                  <input type="range" min={0} max={0.5} step={0.05} value={c.loss} onChange={(e) => {
                      net.setCondition(l.id, { loss: Number(e.target.value) });
                      redraw();
                    }} />
                </label>
                <label className={shared.field}>
                  <span>{t("iot.sim.latency", { value: c.latencyMs })}</span>
                  <input type="range" min={0} max={2000} step={20} value={c.latencyMs} onChange={(e) => {
                      net.setCondition(l.id, { latencyMs: Number(e.target.value) });
                      redraw();
                    }} />
                </label>
                  </>
                )}
                <label className={styles.check}>
                  <input type="checkbox" checked={c.down} onChange={(e) => {
                      net.setCondition(l.id, { down: e.target.checked });
                      redraw();
                    }} />
                  {t("iot.sim.down")}
                </label>
              </div>
              {l.protocol === "ble" && !byDistance(l) ? <p className={shared.meta}>{t("iot.sim.lossBle", { ms: BLE_CONN_INTERVAL_MS })}</p> : null}
            </li>
          );
        })}
      </ul>

      {sensors.length ? (
        <div className={styles.row}>
          {sensors.map((n) => (
            <NodeSource
              key={n.id}
              name={n.name}
              chosen={sources[n.id]?.model.model.id ?? null}
              engine={sources[n.id]?.engine ?? null}
              onChoose={(model, engine) => {
                const next = { ...sources };
                if (model && engine) {
                  next[n.id] = { model, engine };
                  net.setSource(n.id, nodeSource(engine, model.model.sensor));
                } else {
                  delete next[n.id];
                  net.setSource(n.id, null);
                }
                setSources(next);
              }}
            />
          ))}
        </div>
      ) : null}

      {sensors.length ? (
        <div className={styles.row}>
          <label className={shared.field}>
            <span>{t("iot.sim.version")}</span>
            <input type="number" min={1} value={version} onChange={(e) => setVersion(Number(e.target.value))} />
          </label>
          <label className={shared.field}>
            <span>{t("iot.interval")}</span>
            <input type="number" min={100} step={100} value={interval} onChange={(e) => setInterval_(Number(e.target.value))} />
          </label>
          {sensors.map((n) => (
            <button
              key={n.id}
              type="button"
              className={shared.secondary}
              onClick={() => {
                net.sendConfig(n.id, version, Math.max(100, interval));
                setVersion((v) => v + 1);
                redraw();
              }}
            >
              {t("iot.sim.sendConfig", { name: n.name })}
              {view.acks.has(n.name) ? ` · ${t("iot.sim.acked", { version: view.acks.get(n.name) })}` : ""}
            </button>
          ))}
        </div>
      ) : null}

      <Diagnoses list={found} />

      <TelemetryChart series={view.series} now={view.now} />

      {iot.links.some(byDistance) ? <FrameInspector frames={view.frames} name={name} /> : null}

      <h4 className={styles.sub}>{t("iot.sim.log")}</h4>
      {log.length ? (
        <ol className={styles.log}>
          {log.map((e, i) => (
            <li key={`${e.t}-${i}`} data-kind={e.kind}>
              <span className={styles.logT}>{t("iot.sim.at", { s: (e.t / 1000).toFixed(2) })}</span>
              {t(`iot.sim.kinds.${logKey(e)}`, {
                from: e.from === AP ? t("iot.sim.ap") : e.from,
                to: e.to === AP ? t("iot.sim.ap") : e.to,
                attempt: e.attempt ?? "",
                why: t(`iot.radio.why.${e.reason ?? "signal"}`),
                topic: e.topic ?? t(`iot.protocols.${e.protocol}`),
                seq: e.seq ?? "",
                bytes: e.bytes ?? 0,
                version: e.version ?? "",
                behind: e.behind ?? "",
              })}
            </li>
          ))}
        </ol>
      ) : (
        <p className={shared.meta}>{t("iot.sim.empty")}</p>
      )}
    </div>
  );
}
