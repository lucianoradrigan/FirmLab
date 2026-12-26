import { AP2112K, DW01A, RECEIVER_PEAK, runFault, systemEfficiency, type Trip, tripAmps } from "@firmlab/sim-core/power";
import { useState } from "react";
import { Link } from "react-router";
import { type Finding, lineOf, nodeLab, type NodeChoice, qiLab, shareLab } from "@/domain/power/labs";
import { spanOf } from "@/features/board/power/power-budget";
import { CompareBars, LineChart } from "@/ui/charts";
import { Switch } from "@/ui/Switch";
import { Controls, Figures, Lab, Pick, Range, useHours, useLab, Verdicts } from "./parts";
import styles from "./Power.module.css";

const TRIPS = ["overcharge", "overdischarge", "overcurrent", "short"] as const satisfies readonly Trip[];

export function ProtectLab() {
  const { t, num } = useLab();
  const hours = useHours();
  const [kind, setKind] = useState<Trip>("short");
  const [guard, setGuard] = useState(true);
  const [loadA, setLoad] = useState(0.3);
  const [path, setPath] = useState(false);
  const run = runFault(kind, guard);
  const share = shareLab(loadA, path);
  const slow = kind === "overcharge" || kind === "overdischarge";
  const finding: Finding = !guard ? { id: `${kind}-open`, level: "error", values: { a: Math.max(...run.samples.map((s) => Math.abs(s.amps))) } } : { id: kind, level: "ok", values: { ms: (run.tripMs ?? 0) - 20 } };
  return (
    <>
      <Lab>
        <h3>{t("power.protect.faults")}</h3>
        <Controls>
          <Pick at="protect.kind" of={TRIPS} value={kind} onChange={setKind} />
          <Switch label={t("power.protect.guard")} hint={t("power.protect.guardHint")} checked={guard} onChange={setGuard} />
        </Controls>
        <Verdicts block="protect" of={[finding]} />
        <Figures
          of={[
            { label: t("power.protect.at.overcharge"), value: `${num(DW01A.overchargeV, 2)} V`, note: `${num(DW01A.overchargeS * 1000, 0)} ms` },
            { label: t("power.protect.at.overdischarge"), value: `${num(DW01A.overdischargeV, 2)} V`, note: `${num(DW01A.overdischargeS * 1000, 0)} ms` },
            { label: t("power.protect.at.overcurrent"), value: `${num(tripAmps(), 1)} A`, note: `${num(DW01A.overcurrentS * 1000, 0)} ms` },
            { label: t("power.protect.at.short"), value: `${num(DW01A.shortV, 1)} V`, note: `${num(DW01A.shortS * 1e6, 0)} µs` },
          ]}
        />
        {slow ? (
          <LineChart caption={t("power.protect.volts")} x={{ label: "ms", format: (v) => num(v, 0) }} y={{ label: "V", format: (v) => num(v, 2) }} series={[{ id: "v", label: t("power.protect.cellV"), points: run.samples.map((s) => [s.ms, s.cellV] as const) }]} limits={[{ value: kind === "overcharge" ? DW01A.overchargeV : DW01A.overdischargeV, label: t("power.protect.threshold"), bad: true }]} marks={run.tripMs === null ? [] : [{ x: run.tripMs, label: t("power.protect.opens") }]} playable />
        ) : (
          <LineChart caption={t("power.protect.amps")} x={{ label: "ms", format: (v) => num(v, 0) }} y={{ label: "A", format: (v) => num(v, 1), min: 0 }} series={[{ id: "a", label: t("power.protect.outA"), points: run.samples.map((s) => [s.ms, s.amps] as const), slot: 1 }]} limits={[{ value: tripAmps(), label: t("power.protect.threshold"), bad: true }]} marks={run.tripMs === null ? [] : [{ x: run.tripMs, label: t("power.protect.opens") }]} playable />
        )}
        <p>{t("power.protect.sweep")}</p>
      </Lab>
      <Lab>
        <h3>{t("power.protect.share")}</h3>
        <Controls>
          <Pick at="protect.path" of={["cell", "path"] as const} value={path ? "path" : "cell"} onChange={(k) => setPath(k === "path")} />
          <Range label={t("power.protect.load")} min={0} max={1.2} step={0.05} value={loadA} unit="A" onChange={setLoad} />
        </Controls>
        <Verdicts block="protect" of={share.findings} />
        <Figures
          of={[
            { label: t("power.protect.into"), value: `${num(share.into, 2)} A` },
            { label: t("power.charge.time"), value: hours(share.run.doneS === null ? null : share.run.doneS / 3600) },
          ]}
        />
        <LineChart caption={t("power.protect.shareChart")} x={{ label: "h", format: (v) => num(v, 1) }} y={{ label: "A", format: (v) => num(v, 2) }} series={[{ id: "a", label: t("power.charge.cellA"), points: lineOf(share.run, (s) => s.amps) }]} limits={[{ value: 0, label: "" }]} playable />
      </Lab>
    </>
  );
}

const W = Array.from({ length: 41 }, (_, i) => 0.25 + (i * 4.75) / 40);

export function QiLabView() {
  const { t, num } = useLab();
  const hours = useHours();
  const [watts, setWatts] = useState(5);
  const [offset, setOffset] = useState(0);
  const [metal, setMetal] = useState(false);
  const lab = qiLab(watts, offset, metal);
  const c = lab.chain;
  return (
    <Lab>
      <Controls>
        <Range label={t("power.qi.watts")} min={1} max={5} step={0.5} value={watts} unit="W" onChange={setWatts} />
        <Range label={t("power.qi.offset")} min={0} max={16} step={1} value={offset} unit="mm" onChange={setOffset} />
        <Switch label={t("power.qi.metal")} hint={t("power.qi.metalHint")} checked={metal} onChange={setMetal} />
      </Controls>
      <Verdicts block="qi" of={lab.findings} />
      <Figures
        of={[
          { label: t("power.qi.total"), value: `${num(c.total * 100, 0)} %`, note: t("power.qi.totalNote") },
          { label: t("power.qi.cell"), value: `${num(c.cellA, 2)} A` },
          { label: t("power.qi.time"), value: hours(lab.hours), note: t("power.qi.timeNote") },
        ]}
      />
      <div className={styles.charts} data-two>
        <CompareBars
          caption={t("power.qi.chain")}
          unit="W"
          format={(v) => num(v, 1)}
          items={[
            { id: "in", label: t("power.qi.in"), value: c.inW },
            { id: "out", label: t("power.qi.out"), value: c.outW },
            { id: "cell", label: t("power.qi.into"), value: c.cellW },
          ]}
        />
        <LineChart caption={t("power.qi.chart")} x={{ label: "W", format: (v) => num(v, 1) }} y={{ label: "%", format: (v) => num(v, 0), min: 0, max: 100 }} series={[{ id: "sys", label: t("power.qi.system"), points: W.map((w) => [w, systemEfficiency(w) * 100] as const) }]} limits={[{ value: RECEIVER_PEAK * 100, label: t("power.qi.receiver") }]} at={watts} onAt={(v) => setWatts(Math.min(5, Math.max(1, Math.round(v * 2) / 2)))} />
      </div>
    </Lab>
  );
}

export function NodeLab() {
  const { t, num } = useLab();
  const [c, set] = useState<NodeChoice>({ avgMa: 20, peakMa: 500, endV: 3 });
  const lab = nodeLab(c);
  const span = (h: number) => {
    const s = spanOf(h);
    return `${num(s.value, s.value < 10 ? 1 : 0)} ${t(`power.node.units.${s.unit}`)}`;
  };
  const figures = (id: "ldo" | "buckboost") => ({
    label: t(`power.node.reg.${id}`),
    value: span(lab[id].hours),
    note: t("power.node.regNote", { pc: num(lab[id].usable * 100, 0), v: num(lab[id].stopV, 2), w: num(lab[id].heatW, 2) }),
  });
  const fuse = lab.buckboost.fuse;
  return (
    <Lab>
      <p>
        {t("power.node.first")} <Link to="/boards/power">{t("power.node.calculator")}</Link>
      </p>
      <Controls>
        <Range label={t("power.node.avg")} min={1} max={200} step={1} value={c.avgMa} unit="mA" onChange={(avgMa) => set({ ...c, avgMa })} />
        <Range label={t("power.node.peak")} min={50} max={1000} step={50} value={c.peakMa} unit="mA" onChange={(peakMa) => set({ ...c, peakMa })} />
        <Range label={t("power.node.end")} min={2.8} max={3.4} step={0.1} value={c.endV} unit="V" onChange={(endV) => set({ ...c, endV })} />
      </Controls>
      <Verdicts block="node" of={lab.findings} />
      <Figures of={[figures("ldo"), figures("buckboost"), { label: t("power.node.fuse"), value: fuse === null ? t("power.node.noFuse") : `${num(fuse, 1)} A`, note: t("power.node.fuseNote") }, { label: t("power.node.capacity"), value: `${num(3350, 0)} mAh`, note: "NCR18650B" }]} />
      <LineChart
        caption={t("power.node.chart")}
        x={{ label: "h", format: (v) => num(v, v < 10 ? 1 : 0) }}
        y={{ label: "V", format: (v) => num(v, 2), min: 2.8, max: 4.2 }}
        series={[
          { id: "ldo", label: t("power.node.reg.ldo"), points: lab.ldo.curve },
          { id: "bb", label: t("power.node.reg.buckboost"), points: lab.buckboost.curve },
        ]}
        limits={[{ value: AP2112K.outV, label: "3V3" }]}
        playable
      />
    </Lab>
  );
}
