import { balanceMinutes, JEITA, NCR18650B } from "@firmlab/sim-core/power";
import { useState } from "react";
import { adcLab, type AdcChoice, balanceLab, type BalanceChoice, CASES, type ChargeCase, chargeLab, fastLab, type FastChoice, linearLab, type LinearChoice, lineOf, stagesOf } from "@/domain/power/labs";
import { LineChart } from "@/ui/charts";
import { Switch } from "@/ui/Switch";
import { Controls, Figures, Lab, Pick, Range, useBands, useHours, useLab, Verdicts } from "./parts";
import styles from "./Power.module.css";

export function AdcLab() {
  const { t, num } = useLab();
  const [c, set] = useState<AdcChoice>({ cells: 1, topK: 100, nf: 100, switched: false });
  const lab = adcLab(c);
  return (
    <Lab>
      <Controls>
        <Pick at="adc.cells" of={[1, 2, 3] as const} value={c.cells} onChange={(cells) => set({ ...c, cells })} />
        <Pick at="adc.top" of={[100, 200, 330, 390]} value={c.topK} onChange={(topK) => set({ ...c, topK })} format={(k) => `${k}k / 100k`} />
        <Pick at="adc.cap" of={[10, 100, 1000]} value={c.nf} onChange={(nf) => set({ ...c, nf })} format={(k) => (k < 1000 ? `${k} nF` : "1 µF")} />
        <Switch label={t("power.adc.switch")} hint={t("power.adc.switchHint")} checked={c.switched} onChange={(switched) => set({ ...c, switched })} />
      </Controls>
      <Figures
        of={[
          { label: t("power.adc.pin"), value: `${num(lab.pinMax, 2)} V`, note: t("power.adc.pinNote", { v: num(lab.maxV, 1) }) },
          { label: t("power.adc.drain"), value: `${num(lab.amps * 1e6, 0)} µA`, note: t(c.switched ? "power.adc.drainOn" : "power.adc.drainAlways") },
          { label: t("power.adc.tau"), value: `${num(lab.tauMs, 2)} ms`, note: t("power.adc.tauNote", { ms: num(lab.tauMs * 7, 0) }) },
          { label: t("power.adc.error"), value: `±${num(lab.errorV, 2)} V`, note: t("power.adc.errorNote", { pc: num(lab.errorSoc * 50, 0) }) },
        ]}
      />
      <Verdicts block="adc" of={lab.findings} />
      <LineChart
        caption={t(c.switched ? "power.adc.chartSwitched" : "power.adc.chart")}
        x={{ label: "ms", format: (v) => num(v, 1) }}
        y={{ label: "V", format: (v) => num(v, 2), min: 0, max: 3.5 }}
        series={[
          { id: "full", label: t("power.adc.full"), points: lab.full },
          { id: "empty", label: t("power.adc.empty"), points: lab.empty },
        ]}
        limits={[{ value: 2.9, label: t("power.adc.max"), bad: true }, ...(c.switched ? [] : [{ value: 2, label: t("power.adc.trapTop") }, { value: 1.4, label: t("power.adc.trapBottom") }])]}
        bands={c.switched ? [] : [{ from: 0, to: 5, label: t("power.adc.first"), bad: lab.findings.some((f) => f.id === "boot-trap") }]}
        playable
      />
    </Lab>
  );
}

export function ChargeLab() {
  const { t, num } = useLab();
  const hours = useHours();
  const bandsOf = useBands();
  const [which, setCase] = useState<ChargeCase>("normal");
  const [profile, setProfile] = useState<"window" | "jeita">("window");
  const [at, setAt] = useState<number | undefined>();
  const { run, top, findings } = chargeLab(which, profile);
  const bands = bandsOf(stagesOf(run.samples));
  const x = { label: "h", format: (v: number) => num(v, 1) };
  return (
    <Lab>
      <Controls>
        <Pick at="charge.case" of={CASES} value={which} onChange={setCase} />
        <Pick at="charge.profile" of={["window", "jeita"] as const} value={profile} onChange={setProfile} />
      </Controls>
      <Verdicts block="charge" of={findings} />
      <Figures
        of={[
          { label: t("power.charge.time"), value: hours(run.doneS === null ? null : run.doneS / 3600) },
          { label: t("power.charge.top"), value: `${num(top, 2)} A` },
          { label: t("power.charge.maxV"), value: `${num(run.maxV, 2)} V` },
          { label: t("power.charge.kept"), value: `${num(run.energy.stored / 3600, 1)} Wh`, note: t("power.charge.lost", { wh: num((run.energy.cellLoss + run.energy.chargerLoss) / 3600, 1) }) },
        ]}
      />
      <div className={styles.charts} data-two>
        <LineChart caption={t("power.charge.volts")} x={x} y={{ label: "V", format: (v) => num(v, 2), min: 2, max: 4.4 }} series={[{ id: "v", label: t("power.charge.cellV"), points: lineOf(run, (s) => s.volts) }]} limits={[{ value: 4.2, label: `${num(4.2, 1)} V` }]} bands={bands} at={at} onAt={setAt} playable />
        <LineChart caption={t("power.charge.amps")} x={x} y={{ label: "A", format: (v) => num(v, 2), min: 0, max: 1 }} series={[{ id: "a", label: t("power.charge.cellA"), points: lineOf(run, (s) => s.amps), slot: 1 }]} bands={bands} at={at} onAt={setAt} />
      </div>
      <p>{t("power.charge.jeita", { cool: num(JEITA.cool ?? 0, 0), warm: num(JEITA.warm ?? 0, 0), max: num(JEITA.max, 0) })}</p>
    </Lab>
  );
}

export function LinearLab() {
  const { t, num } = useLab();
  const hours = useHours();
  const [c, set] = useState<LinearChoice>({ ohms: 2000, inputV: 5, theta: 230, ambientC: 25 });
  const [at, setAt] = useState<number | undefined>();
  const lab = linearLab(c);
  const x = { label: "h", format: (v: number) => num(v, 1) };
  return (
    <Lab>
      <Controls>
        <Pick at="linear.r" of={[2000, 3300, 5000, 10_000]} value={c.ohms} onChange={(ohms) => set({ ...c, ohms })} format={(r) => `${num(r / 1000, 1)} kΩ`} />
        <Pick at="linear.copper" of={[230, 130] as const} value={c.theta} onChange={(theta) => set({ ...c, theta })} />
        <Range label={t("power.linear.input")} min={4.5} max={6} step={0.1} value={c.inputV} unit="V" onChange={(inputV) => set({ ...c, inputV })} />
        <Range label={t("power.linear.ambient")} min={5} max={45} step={5} value={c.ambientC} unit="°C" onChange={(ambientC) => set({ ...c, ambientC })} />
      </Controls>
      <p className={styles.formula}>
        {`I = 1000 V / R = ${num(lab.set * 1000, 0)} mA`}
        <br />
        {`P = (Vin − Vcell) · I = (${num(c.inputV, 1)} − ${num(3, 1)}) · ${num(lab.set, 2)} = ${num(lab.wouldW, 2)} W`}
      </p>
      <Figures
        of={[
          { label: t("power.linear.would"), value: `${num(lab.wouldC, 0)} °C`, note: t("power.linear.wouldNote", { theta: c.theta }) },
          { label: t("power.linear.real"), value: `${num(lab.real * 1000, 0)} mA`, note: t("power.linear.realNote") },
          { label: t("power.linear.hot"), value: `${num(lab.run.maxJunctionC, 0)} °C`, note: `${num(lab.maxW, 2)} W` },
          { label: t("power.charge.time"), value: hours(lab.run.doneS === null ? null : lab.run.doneS / 3600) },
        ]}
      />
      <Verdicts block="linear" of={lab.findings} />
      <div className={styles.charts} data-two>
        <LineChart caption={t("power.linear.amps")} x={x} y={{ label: "mA", format: (v) => num(v, 0), min: 0 }} series={[{ id: "a", label: t("power.charge.cellA"), points: lineOf(lab.run, (s) => s.amps * 1000) }]} limits={[{ value: lab.set * 1000, label: t("power.linear.set") }]} at={at} onAt={setAt} playable />
        <LineChart caption={t("power.linear.temp")} x={x} y={{ label: "°C", format: (v) => num(v, 0), min: 0, max: 150 }} series={[{ id: "j", label: t("power.linear.chip"), points: lineOf(lab.run, (s) => s.junctionC), slot: 1 }]} limits={[{ value: 125, label: t("power.linear.limit"), bad: true }]} at={at} onAt={setAt} />
      </div>
    </Lab>
  );
}

export function FastLab() {
  const { t, num } = useLab();
  const hours = useHours();
  const [c, set] = useState<FastChoice>({ cell: "ncr", amps: 1.6, input: "pd9", tempC: 25, firmware: true });
  const [at, setAt] = useState<number | undefined>();
  const lab = fastLab(c);
  const x = { label: "h", format: (v: number) => num(v, 1) };
  return (
    <Lab>
      <Controls>
        <Pick at="fast.cell" of={["ncr", "p28a"] as const} value={c.cell} onChange={(cell) => set({ ...c, cell })} />
        <Pick at="fast.input" of={["usb", "c15", "pd9"] as const} value={c.input} onChange={(input) => set({ ...c, input })} />
        <Range label={t("power.fast.amps")} min={0.5} max={5} step={0.1} value={c.amps} unit="A" onChange={(amps) => set({ ...c, amps })} />
        <Range label={t("power.fast.temp")} min={-10} max={50} step={1} value={c.tempC} unit="°C" onChange={(tempC) => set({ ...c, tempC })} />
        <Switch label={t("power.fast.firmware")} hint={t("power.fast.firmwareHint")} checked={c.firmware} onChange={(firmware) => set({ ...c, firmware })} />
      </Controls>
      <Verdicts block="fast" of={lab.findings} />
      <Figures
        of={[
          { label: t("power.fast.real"), value: `${num(lab.real, 2)} A`, note: t("power.fast.realNote", { c: num((lab.real * 1000) / lab.capacityMah, 2) }) },
          { label: t("power.fast.limit"), value: `${num(lab.limit, 2)} A`, note: t("power.fast.limitNote") },
          { label: t("power.charge.time"), value: hours(lab.run.doneS === null ? null : lab.run.doneS / 3600), note: t("power.fast.slowNote", { h: hours(lab.slow.doneS === null ? null : lab.slow.doneS / 3600) }) },
          { label: t("power.fast.cellC"), value: `${num(lab.run.maxCellC, 0)} °C`, note: t("power.illustrative") },
        ]}
      />
      <div className={styles.charts} data-two>
        <LineChart
          caption={t("power.fast.charge")}
          x={x}
          y={{ label: "%", format: (v) => num(v, 0), min: 0, max: 100 }}
          series={[
            { id: "fast", label: t("power.fast.this"), points: lineOf(lab.run, (s) => s.soc * 100) },
            { id: "slow", label: t("power.fast.slow"), points: lineOf(lab.slow, (s) => s.soc * 100) },
          ]}
          at={at}
          onAt={setAt}
          playable
        />
        <LineChart caption={t("power.fast.current")} x={x} y={{ label: "A", format: (v) => num(v, 2), min: 0 }} series={[{ id: "a", label: t("power.charge.cellA"), points: lineOf(lab.run, (s) => s.amps), slot: 2 }]} limits={[{ value: lab.limit, label: t("power.fast.cellLimit"), bad: true }]} at={at} onAt={setAt} />
      </div>
    </Lab>
  );
}

export function BalanceLabView() {
  const { t, num } = useLab();
  const hours = useHours();
  const [c, set] = useState<BalanceChoice>({ ahead: 0.1, watch: "pack", balancer: "none" });
  const [mah, setMah] = useState(50);
  const lab = balanceLab(c);
  const cell = (k: number) => lab.run.samples.map((s) => [s.s / 3600, s.cells[k]?.volts ?? 0] as const);
  return (
    <Lab>
      <Controls>
        <Range label={t("power.balance.ahead")} min={0} max={20} step={1} value={Math.round(c.ahead * 100)} unit="%" onChange={(pc) => set({ ...c, ahead: pc / 100 })} />
        <Pick at="balance.watch" of={["pack", "cells"] as const} value={c.watch} onChange={(watch) => set({ ...c, watch })} />
        <Pick at="balance.balancer" of={["none", "resistor", "hy2213", "chip"] as const} value={c.balancer} onChange={(balancer) => set({ ...c, balancer })} />
      </Controls>
      <Verdicts block="balance" of={lab.findings} />
      <Figures
        of={[
          { label: t("power.balance.pack"), value: `${num(lab.packV, 2)} V`, note: t("power.balance.packNote") },
          { label: t("power.balance.highest"), value: `${num(lab.run.maxCellV, 2)} V`, note: t("power.balance.highestNote") },
          { label: t("power.charge.time"), value: hours(lab.run.doneS === null ? null : lab.run.doneS / 3600) },
          { label: t("power.balance.spread"), value: `${num(lab.run.spreadV * 1000, 0)} mV` },
        ]}
      />
      <LineChart
        caption={t("power.balance.chart")}
        x={{ label: "h", format: (v) => num(v, 1) }}
        y={{ label: "V", format: (v) => num(v, 2), min: 3.6, max: 4.4 }}
        series={[
          { id: "c1", label: t("power.balance.cell1"), points: cell(0) },
          { id: "c2", label: t("power.balance.cell2"), points: cell(1) },
        ]}
        limits={[{ value: 4.2, label: t("power.balance.full"), bad: true }]}
        playable
      />
      <h3>{t("power.balance.calcTitle")}</h3>
      <Controls>
        <Range label={t("power.balance.mah")} min={10} max={300} step={10} value={mah} unit="mAh" onChange={setMah} />
      </Controls>
      <p className={styles.formula}>
        {`33 Ω: I = ${num(4.2, 1)} V / 33 Ω = ${num((4.2 / 33) * 1000, 0)} mA · P = ${num((4.2 * 4.2) / 33, 2)} W · t = ${num(balanceMinutes(mah, 4.2 / 33), 1)} min`}
        <br />
        {`BQ25887: I = 400 mA · t = ${num(balanceMinutes(mah, 0.4), 1)} min`}
      </p>
      <p>{t("power.balance.share", { pc: num((mah / NCR18650B.capacityMah) * 100, 1) })}</p>
    </Lab>
  );
}
