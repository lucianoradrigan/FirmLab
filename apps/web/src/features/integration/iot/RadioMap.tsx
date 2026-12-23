import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_CHANNEL, type IotRadio, type IotState, VIRTUAL_BROKER } from "@/domain/iot";
import { AP, byDistance, DEFAULT_RADIO, environmentOf, frameBytes, linkBudgets, type Place, placeOf, profileOf, qualityOf, TYPICAL_BYTES, worstQuality } from "@/domain/iot-radio";
import shared from "../Integration.module.css";
import { EnvironmentFields } from "./EnvironmentFields";
import styles from "./Iot.module.css";
import { distanceText } from "./radio-text";
import { RangeChart } from "./RangeChart";

/** The map's width in metres: the first that holds every station. */
const WIDTHS = [4, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000] as const;
const W = 640;
const H = 400;
const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(2));

/**
 * Línea T, T4.7: where the stations are, in metres, and what each link by distance gets from it. A
 * station moves by dragging it, with the arrows or by its two numbers; the link's signal, margin and
 * losses follow at once.
 */
export function RadioMap({ iot, onChange }: { readonly iot: IotState; readonly onChange: (iot: IotState) => void }) {
  const { t } = useTranslation("integration");
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ readonly id: string; readonly width: number } | null>(null);
  const [chosen, setChosen] = useState("");

  const links = iot.links.filter(byDistance);
  const wifi = links.some((l) => l.protocol !== "espnow" && l.protocol !== "ble");
  const nodes = iot.nodes.filter((n) => n.board !== VIRTUAL_BROKER);
  const stations = [...(wifi ? [{ id: AP, name: t("iot.radio.ap") }] : []), ...nodes.map((n) => ({ id: n.id, name: n.name }))];
  const radio = iot.radio ?? DEFAULT_RADIO;
  const setRadio = (change: Partial<IotRadio>) => onChange({ ...iot, radio: { ...radio, ...change } });

  const places = new Map(stations.map((s) => [s.id, placeOf(iot, s.id)]));
  const reach = Math.max(...[...places.values()].map((p) => Math.max(Math.abs(p.x), Math.abs(p.y) * (W / H))));
  // While one is dragged the scale stays still under the pointer.
  const width = drag?.width ?? WIDTHS.find((w) => w * 0.44 >= reach) ?? Math.ceil(reach * 2.4);
  const scale = W / width;
  const step = width / 100;
  const X = (m: number) => W / 2 + m * scale;
  const Y = (m: number) => H / 2 - m * scale;

  const move = (id: string, p: Place) => {
    const limit = 50_000;
    const x = Math.min(limit, Math.max(-limit, p.x));
    const y = Math.min(limit, Math.max(-limit, p.y));
    onChange(id === AP ? { ...iot, radio: { ...radio, ap: { ...radio.ap, x, y } } } : { ...iot, nodes: iot.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)) });
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = svg.current?.getBoundingClientRect();
    if (!drag || !box?.width) return;
    const px = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    const py = Math.min(1, Math.max(0, (e.clientY - box.top) / box.height));
    move(drag.id, { x: round((px - 0.5) * width, step / 2), y: round((0.5 - py) * (width * H) / W, step / 2) });
  };
  const onKeyDown = (e: KeyboardEvent, id: string) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    const p = places.get(id);
    if (!by || !p) return;
    e.preventDefault();
    const k = e.shiftKey ? step * 10 : step;
    move(id, { x: round(p.x + (by[0] ?? 0) * k, 0.01), y: round(p.y + (by[1] ?? 0) * k, 0.01) });
  };
  // With many stations their texts would cover the drawing: the names stay in the list below.
  const crowded = stations.length > 10;
  const labelled = (id: string) => !crowded || id === AP || iot.nodes.some((n) => n.id === id && n.role !== "sensor");
  const name = (id: string) => stations.find((s) => s.id === id)?.name ?? id;
  const rows = links.map((l) => ({ l, n: iot.links.indexOf(l) + 1, hops: linkBudgets(iot, l) }));
  const ruler = WIDTHS.findLast((w) => w <= width / 4) ?? 1;
  const hops = rows.flatMap((r) => r.hops.map((h, i) => ({ ...h, l: r.l, key: `${r.l.id}|${i}`, n: r.n })));
  const shown = hops.find((h) => h.key === chosen) ?? hops[0];

  return (
    <div className={styles.sim}>
      <h4 className={styles.sub}>{t("iot.radio.title")}</h4>
      <p className={styles.note}>{t("iot.radio.note")}</p>
      <div className={styles.row}>
        <EnvironmentFields env={environmentOf(iot)} onChange={({ id, ...numbers }) => setRadio({ env: id, ...numbers })} />
        {wifi ? (
          <>
            <label className={shared.field}>
              <span>{t("iot.radio.wifi")}</span>
              <select value={radio.wifi ?? "wifi-b-1m"} onChange={(e) => setRadio({ wifi: e.target.value === "wifi-n-mcs7" ? "wifi-n-mcs7" : "wifi-b-1m" })}>
                <option value="wifi-b-1m">{t("iot.radio.profiles.wifi-b-1m")}</option>
                <option value="wifi-n-mcs7">{t("iot.radio.profiles.wifi-n-mcs7")}</option>
              </select>
            </label>
            <label className={shared.field}>
              <span>{t("iot.radio.apChannel")}</span>
              <select value={radio.ap?.channel ?? DEFAULT_CHANNEL} onChange={(e) => setRadio({ ap: { ...placeOf(iot, AP), channel: Number(e.target.value) } })}>
                {Array.from({ length: 13 }, (_, i) => i + 1).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
        {links.some((l) => l.protocol === "ble") ? (
          <label className={shared.field}>
            <span>{t("iot.radio.ble")}</span>
            <select value={radio.ble ?? "ble-1m"} onChange={(e) => setRadio({ ble: e.target.value === "ble-coded-125k" ? "ble-coded-125k" : "ble-1m" })}>
              <option value="ble-1m">{t("iot.radio.profiles.ble-1m")}</option>
              <option value="ble-coded-125k">{t("iot.radio.profiles.ble-coded-125k")}</option>
            </select>
          </label>
        ) : null}
      </div>

      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className={styles.map}
        role="group"
        aria-label={t("iot.radio.map", { width: distanceText(width) })}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
      >
        {rows.map((r) =>
          r.hops.map((h) => {
            const a = places.get(h.from);
            const b = places.get(h.to);
            if (!a || !b) return null;
            const q = qualityOf(h.budget.marginDb);
            return (
              <g key={`${r.l.id}-${h.from}`} data-quality={q} aria-hidden="true">
                <line x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} className={styles.hop} />
                {crowded ? null : <text x={(X(a.x) + X(b.x)) / 2} y={(Y(a.y) + Y(b.y)) / 2 - 6} textAnchor="middle" className={styles.hopText}>
                  {t("iot.radio.dbm", { v: h.budget.rssiDbm.toFixed(0) })}
                </text>}
              </g>
            );
          }),
        )}
        <g aria-hidden="true">
          <path d={`M12 ${H - 18}v6h${ruler * scale}v-6`} className={styles.ruler} />
          <text x={12} y={H - 24} className={styles.hopText}>
            {distanceText(ruler)}
          </text>
        </g>
        {stations.map((s) => {
          const p = places.get(s.id) ?? { x: 0, y: 0 };
          return (
            <g
              key={s.id}
              transform={`translate(${X(p.x)} ${Y(p.y)})`}
              className={styles.station}
              data-ap={s.id === AP || undefined}
              role="button"
              tabIndex={0}
              aria-label={t("iot.radio.station", { name: s.name, x: p.x, y: p.y })}
              onKeyDown={(e) => onKeyDown(e, s.id)}
              onPointerDown={(e) => {
                svg.current?.setPointerCapture?.(e.pointerId);
                setDrag({ id: s.id, width });
              }}
            >
              <circle r={22} className={styles.grab} />
              {s.id === AP ? <rect x={-10} y={-10} width={20} height={20} rx={4} /> : <circle r={10} />}
              {labelled(s.id) ? (
                <text y={28} textAnchor="middle">
                  {s.name}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <p className={styles.note}>{t("iot.radio.mapHint")}</p>

      <ul className={styles.places}>
        {stations.map((s) => {
          const p = places.get(s.id) ?? { x: 0, y: 0 };
          return (
            <li key={s.id}>
              <span>{s.name}</span>
              {(["x", "y"] as const).map((k) => (
                <label key={k} className={`${shared.field} ${styles.number}`}>
                  <span>{t("iot.radio.place", { axis: k })}</span>
                  <input
                    type="number"
                    step={step}
                    value={p[k]}
                    aria-label={t("iot.radio.placeOf", { axis: k, name: s.name })}
                    onChange={(e) => {
                      if (e.target.value !== "" && Number.isFinite(e.target.valueAsNumber)) move(s.id, { ...p, [k]: e.target.valueAsNumber });
                    }}
                  />
                </label>
              ))}
            </li>
          );
        })}
      </ul>

      <ul className={styles.budgets} aria-label={t("iot.radio.links")}>
        {rows.map((r) => (
          <li key={r.l.id} data-quality={worstQuality(r.hops)}>
            <strong>{t("iot.radio.link", { n: r.n, quality: t(`iot.radio.quality.${worstQuality(r.hops)}`) })}</strong>
            {r.hops.map((h) => (
              <span key={h.from}>
                {t("iot.radio.hop", {
                  from: name(h.from),
                  to: name(h.to),
                  d: distanceText(h.budget.distanceM),
                  rssi: h.budget.rssiDbm.toFixed(1),
                  margin: h.budget.marginDb.toFixed(1),
                  per: (h.budget.per * 100).toFixed(1),
                })}
              </span>
            ))}
          </li>
        ))}
      </ul>

      {shown ? (
        <>
          <label className={`${shared.field} ${styles.narrow}`}>
            <span>{t("iot.radio.chart.of")}</span>
            <select value={shown.key} onChange={(e) => setChosen(e.target.value)}>
              {hops.map((h) => (
                <option key={h.key} value={h.key}>
                  {h.n}: {name(h.from)} → {name(h.to)}
                </option>
              ))}
            </select>
          </label>
          <RangeChart profile={profileOf(iot, shown.l)} env={environmentOf(iot)} bytes={frameBytes(shown.l, TYPICAL_BYTES[shown.l.format])} at={shown.budget} />
        </>
      ) : null}
    </div>
  );
}
