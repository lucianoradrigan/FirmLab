import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { Board } from "@/domain/board";
import { runsLinux } from "@/domain/board";
import {
  addBlock,
  channelOf,
  checkIot,
  ESPNOW_BOARDS,
  ESPNOW_BROADCAST,
  fakeMac,
  FORMATS,
  type IotLink,
  type IotNode,
  type IotState,
  newLink,
  nextName,
  NODE_ROLES,
  PROTOCOLS,
  removeNode,
  VIRTUAL_BROKER,
} from "@/domain/iot";
import { byDistance, DEFAULT_RADIO } from "@/domain/iot-radio";
import { newId } from "@/domain/integration";
import { protocolPath } from "@/features/protocols/paths";
import { blocksFor } from "@/platform/block-registry";
import { Icon } from "@/ui/Icon";
import shared from "../Integration.module.css";
import { IotSimulation } from "./IotSimulation";
import { RadioLab } from "./RadioLab";
import { RadioMap } from "./RadioMap";
import styles from "./Iot.module.css";

const pick = <T extends string>(list: readonly T[], v: string): T | undefined => list.find((x) => x === v);

/**
 * The project's network (Etapa 16.6): its nodes (one per physical board, plus the browser's
 * broker), the links with their parameters, what the checks find, and the simulation.
 */
export function IotSection(props: {
  readonly iot: IotState | undefined;
  readonly boards: readonly Board[];
  readonly onChange: (iot: IotState | undefined) => void;
}) {
  const { t, i18n } = useTranslation("integration");
  const { iot, boards, onChange } = props;
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  const boardName = (id: string) => (id === VIRTUAL_BROKER ? t("iot.virtualBroker") : (boards.find((b) => b.id === id)?.display.short ?? id));

  if (!iot) {
    return (
      <section aria-labelledby="iot-title" className={shared.section}>
        <div className={shared.sectionHead}>
          <h3 id="iot-title">{t("iot.title")}</h3>
          <p>{t("iot.none")}</p>
        </div>
        <p>
          <button type="button" className={shared.secondary} onClick={() => onChange({ nodes: [], links: [] })}>
            {t("iot.start")}
          </button>
        </p>
      </section>
    );
  }

  const setNode = (id: string, change: Partial<IotNode>) => onChange({ ...iot, nodes: iot.nodes.map((n) => (n.id === id ? { ...n, ...change } : n)) });
  const setLink = (id: string, change: Partial<IotLink>) => onChange({ ...iot, links: iot.links.map((l) => (l.id === id ? { ...l, ...change } : l)) });
  const setReach = (id: string, distance: boolean) =>
    onChange({
      ...iot,
      ...(distance && !iot.radio ? { radio: DEFAULT_RADIO } : {}),
      links: iot.links.map((l) => (l.id === id ? { ...l, reach: distance ? ("distance" as const) : undefined } : l)),
    });
  const addNode = (board: string) => {
    const b = boards.find((x) => x.id === board);
    const role = board === VIRTUAL_BROKER ? "broker" : b && runsLinux(b) ? "gateway" : "sensor";
    onChange({ ...iot, nodes: [...iot.nodes, { id: newId(), board, role, name: nextName(iot, role), blocks: [] }] });
  };
  const addLink = () => {
    const from = iot.nodes.find((n) => n.role === "sensor") ?? iot.nodes[0];
    const to = iot.nodes.find((n) => n.role === "gateway") ?? iot.nodes[1];
    if (!from || !to) return;
    const broker = iot.nodes.find((n) => n.role === "broker");
    onChange({ ...iot, links: [...iot.links, newLink(newId(), from, to, broker ? "mqtt" : "udp", broker)] });
  };
  const changeProtocol = (l: IotLink, protocol: IotLink["protocol"]) => {
    const from = iot.nodes.find((n) => n.id === l.from);
    const to = iot.nodes.find((n) => n.id === l.to);
    if (!from || !to) return;
    const fresh = newLink(l.id, from, to, protocol, iot.nodes.find((n) => n.role === "broker"), fakeMac(iot, to.id));
    onChange({ ...iot, links: iot.links.map((x) => (x.id === l.id ? { ...fresh, format: l.format, ...(l.reach ? { reach: l.reach } : {}) } : x)) });
  };
  const warnings = checkIot(iot);
  const nodeName = (id: string) => iot.nodes.find((n) => n.id === id)?.name ?? id;
  const linkN = (id: string) => iot.links.findIndex((l) => l.id === id) + 1;

  return (
    <section aria-labelledby="iot-title" className={shared.section}>
      <div className={shared.sectionHead}>
        <h3 id="iot-title">{t("iot.title")}</h3>
        <p>{t("iot.hint")}</p>
      </div>

      <h4 className={styles.sub}>{t("iot.nodes")}</h4>
      <ul className={styles.list}>
        {iot.nodes.map((n) => {
          const available = blocksFor(n.board === VIRTUAL_BROKER ? "raspberry-pi-5" : n.board).filter(
            (b) => !n.blocks.includes(b.id) && (n.board !== VIRTUAL_BROKER || b.kind === "broker"),
          );
          return (
            <li key={n.id} className={styles.card}>
              <div className={styles.row}>
                <label className={shared.field}>
                  <span>{t("iot.name")}</span>
                  <input value={n.name} maxLength={40} onChange={(e) => setNode(n.id, { name: e.target.value.replace(/[^\w-]/g, "") })} />
                </label>
                <label className={shared.field}>
                  <span>{t("iot.role")}</span>
                  <select value={n.role} onChange={(e) => setNode(n.id, { role: pick(NODE_ROLES, e.target.value) ?? n.role })}>
                    {NODE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t(`iot.roles.${r}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <span className={shared.meta}>{boardName(n.board)}</span>
                {ESPNOW_BOARDS.has(n.board) ? (
                  <>
                    <label className={shared.field}>
                      <span>{t("iot.channel")}</span>
                      <select value={channelOf(n)} onChange={(e) => setNode(n.id, { channel: Number(e.target.value) })}>
                        {Array.from({ length: 13 }, (_, i) => i + 1).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className={shared.meta} title={t("iot.macNote")}>
                      {t("iot.mac", { mac: fakeMac(iot, n.id) })}
                    </span>
                  </>
                ) : null}
                <button type="button" className={shared.quiet} onClick={() => onChange(removeNode(iot, n.id))} aria-label={t("iot.removeNode", { name: n.name })}>
                  <Icon name="close" size={16} />
                </button>
              </div>
              {n.role === "sensor" && n.board !== VIRTUAL_BROKER ? <p className={styles.note}>{t("iot.behaviour")}</p> : null}
              <div className={styles.row}>
                {n.blocks.map((b) => (
                  <span key={b} className={styles.chip}>
                    <code>{b}</code>
                    <button
                      type="button"
                      className={styles.chipX}
                      aria-label={t("iot.removeBlock", { block: b })}
                      onClick={() => setNode(n.id, { blocks: n.blocks.filter((x) => x !== b) })}
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </span>
                ))}
                {available.length ? (
                  <label className={shared.field}>
                    <span>{t("iot.addBlock")}</span>
                    <select value="" onChange={(e) => e.target.value && onChange(addBlock(iot, n.id, e.target.value))}>
                      <option value="">{t("iot.chooseBlock")}</option>
                      {available.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name[lang]}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <label className={`${shared.field} ${styles.narrow}`}>
        <span>{t("iot.addNode")}</span>
        <select value="" onChange={(e) => e.target.value && addNode(e.target.value)}>
          <option value="">{t("iot.chooseBoard")}</option>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.display.short}
            </option>
          ))}
          <option value={VIRTUAL_BROKER}>{t("iot.virtualBroker")}</option>
        </select>
      </label>

      <h4 className={styles.sub}>{t("iot.links")}</h4>
      <ol className={styles.list}>
        {iot.links.map((l) => (
          <li key={l.id} className={styles.card}>
            <div className={styles.row}>
              {(["from", "to"] as const).map((end) => (
                <label key={end} className={shared.field}>
                  <span>{t(`iot.${end}`)}</span>
                  <select value={l[end]} onChange={(e) => setLink(l.id, { [end]: e.target.value })}>
                    {iot.nodes
                      .filter((n) => n.role !== "broker")
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
              <label className={shared.field}>
                <span>{t("iot.protocol")}</span>
                <select value={l.protocol} onChange={(e) => changeProtocol(l, pick(PROTOCOLS, e.target.value) ?? l.protocol)}>
                  {PROTOCOLS.map((p) => (
                    <option key={p} value={p}>
                      {t(`iot.protocols.${p}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className={shared.field}>
                <span>{t("iot.format")}</span>
                <select value={l.format} onChange={(e) => setLink(l.id, { format: pick(FORMATS, e.target.value) ?? l.format })}>
                  {FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {t(`iot.formats.${f}`)}
                    </option>
                  ))}
                </select>
              </label>
              <p className={styles.about}>
                <Link to={protocolPath(l.protocol)}>{t("iot.about", { name: t(`iot.protocols.${l.protocol}`) })}</Link>
                {" · "}
                <Link to={protocolPath(l.format)}>{t("iot.about", { name: t(`iot.formats.${l.format}`) })}</Link>
              </p>
              <label className={shared.field}>
                <span>{t("iot.interval")}</span>
                <input type="number" min={100} step={100} value={l.intervalMs} onChange={(e) => setLink(l.id, { intervalMs: Number(e.target.value) })} />
              </label>
              <label className={shared.field}>
                <span>{t("iot.reach.label")}</span>
                <select value={l.reach ?? "manual"} onChange={(e) => setReach(l.id, e.target.value === "distance")}>
                  <option value="manual">{t("iot.reach.manual")}</option>
                  <option value="distance">{t("iot.reach.distance")}</option>
                </select>
              </label>
              <button type="button" className={shared.quiet} onClick={() => onChange({ ...iot, links: iot.links.filter((x) => x.id !== l.id) })} aria-label={t("iot.removeLink", { n: linkN(l.id) })}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className={styles.row}>
              {l.protocol === "mqtt" ? (
                <>
                  <label className={shared.field}>
                    <span>{t("iot.broker")}</span>
                    <select value={l.broker ?? ""} onChange={(e) => setLink(l.id, { broker: e.target.value })}>
                      <option value="">—</option>
                      {iot.nodes
                        .filter((n) => n.role === "broker")
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className={`${shared.field} ${styles.wide}`}>
                    <span>{t("iot.topic")}</span>
                    <input value={l.topic ?? ""} onChange={(e) => setLink(l.id, { topic: e.target.value })} />
                  </label>
                  <label className={`${shared.field} ${styles.wide}`}>
                    <span>{t("iot.filter")}</span>
                    <input value={l.filter ?? ""} onChange={(e) => setLink(l.id, { filter: e.target.value })} />
                  </label>
                  <label className={shared.field}>
                    <span>{t("iot.qos")}</span>
                    <select value={l.qos ?? 0} onChange={(e) => setLink(l.id, { qos: e.target.value === "1" ? 1 : 0 })}>
                      <option value={0}>0</option>
                      <option value={1}>1</option>
                    </select>
                  </label>
                  <label className={styles.check}>
                    <input type="checkbox" checked={l.retain ?? false} onChange={(e) => setLink(l.id, { retain: e.target.checked })} />
                    {t("iot.retain")}
                  </label>
                </>
              ) : l.protocol === "espnow" ? (
                <>
                  <label className={`${shared.field} ${styles.wide}`}>
                    <span>{t("iot.peer")}</span>
                    <select value={l.peer === ESPNOW_BROADCAST ? "broadcast" : "unicast"} onChange={(e) => setLink(l.id, { peer: e.target.value === "broadcast" ? ESPNOW_BROADCAST : fakeMac(iot, l.to) })}>
                      <option value="unicast">{t("iot.peerUnicast", { mac: fakeMac(iot, l.to) })}</option>
                      <option value="broadcast">{t("iot.peerBroadcast")}</option>
                    </select>
                  </label>
                  <p className={styles.note}>{t("iot.espnowNote")}</p>
                </>
              ) : l.protocol === "ble" ? (
                <>
                  <label className={`${shared.field} ${styles.wide}`}>
                    <span>{t("iot.service")}</span>
                    <input value={l.service ?? ""} onChange={(e) => setLink(l.id, { service: e.target.value })} />
                  </label>
                  <label className={`${shared.field} ${styles.wide}`}>
                    <span>{t("iot.characteristic")}</span>
                    <input value={l.characteristic ?? ""} onChange={(e) => setLink(l.id, { characteristic: e.target.value })} />
                  </label>
                </>
              ) : (
                <label className={shared.field}>
                  <span>{t("iot.port")}</span>
                  <input type="number" min={1} max={65535} value={l.port ?? ""} onChange={(e) => setLink(l.id, { port: Number(e.target.value) })} />
                </label>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p>
        <button type="button" className={shared.secondary} onClick={addLink} disabled={iot.nodes.filter((n) => n.role !== "broker").length < 2}>
          {t("iot.addLink")}
        </button>
      </p>

      {warnings.length ? (
        <ul className={shared.warnings} aria-live="polite">
          {warnings.map((w) => (
            <li key={`${w.kind}-${"link" in w ? w.link : w.node}`}>
              <Icon name="warning" size={16} />
              {"link" in w
                ? t(`iot.warnings.${w.kind}`, { n: linkN(w.link), ...(w.kind === "channelMismatch" ? { a: w.from, b: w.to } : {}) })
                : t(`iot.warnings.${w.kind}`, { name: nodeName(w.node) })}
            </li>
          ))}
        </ul>
      ) : (
        <p className={shared.meta}>{t("iot.ok")}</p>
      )}

      {iot.links.some(byDistance) ? <RadioMap iot={iot} onChange={onChange} /> : null}
      {iot.links.length ? <IotSimulation key={JSON.stringify(iot.links) + iot.nodes.map((n) => n.name).join()} iot={iot} /> : null}
      <RadioLab />
    </section>
  );
}
