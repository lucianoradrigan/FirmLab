import { KEYPAD_KEYS, luxFromVolts, type MotorShaft, stepperDegrees, stepperRpm, stripCurrentMa } from "@firmlab/sim-core/parts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PartLive } from "@/domain/parts/live";
import { MotorDiagnosis } from "@/features/diagnosis/MotorDiagnosis";
import styles from "./parts-sim.module.css";
import { useTone } from "./use-tone";

// Etapa 23.2: what a part does while the program runs, drawn from its behaviour model
// (domain/parts/live.ts), and the control the student moves for the parts that read the outside
// (distance, light, keys). The same view in a part's «Pruébalo» and in a project's simulation.

export interface PartControls {
  /** HC-SR04: the object's distance. */
  readonly cm?: number;
  readonly onCm?: (cm: number) => void;
  /** LDR: the light, and the board's logic supply for the divider. */
  readonly lux?: number;
  readonly onLux?: (lux: number) => void;
  readonly vcc?: number;
  /** Keypad: the key held (its index in KEYPAD_KEYS), −1 when none. */
  readonly onKey?: (index: number) => void;
  /** Línea T, T2.6: how loaded a motor is, 0…1. */
  readonly load?: number;
  readonly onLoad?: (load: number) => void;
  /** T2b.3: a battery holder's switch. */
  readonly onSwitch?: () => void;
}

export function PartLiveView({ live, name, controls, shaft, readOnly }: { readonly live: PartLive; readonly name: string; readonly controls?: PartControls; readonly shaft?: MotorShaft | undefined; /** Its controls are elsewhere on the page (a project's panel): only what it does. */ readonly readOnly?: boolean }) {
  const { t } = useTranslation("parts");
  if (readOnly && (live.kind === "distance" || live.kind === "light" || live.kind === "keypad" || live.kind === "none" || live.kind === "led")) return null;
  return (
    <figure className={styles.live} aria-label={t("sim.label", { name })}>
      <Body live={live} controls={controls ?? {}} shaft={shaft} />
      {live.kind === "motor" && !readOnly ? <MotorDiagnosis name={name} blocked={live.powered === false ? null : (live.blocked ?? null)} driven={live.state.rpm !== 0} /> : null}
      <figcaption className={styles.name}>{name}</figcaption>
    </figure>
  );
}

/** A shaft seen from its tip: at an angle, or going round at a speed. */
function Dial({ deg, rpm = 0 }: { readonly deg?: number; readonly rpm?: number }) {
  const spin = rpm === 0 ? { animation: "none" } : { animationDuration: `${60 / Math.abs(rpm)}s`, animationDirection: rpm < 0 ? "reverse" : "normal" };
  return (
    <svg viewBox="0 0 80 80" className={styles.drawing} aria-hidden="true">
      <circle cx="40" cy="40" r="34" className={styles.body} />
      <g className={deg === undefined ? styles.wheel : undefined} style={deg === undefined ? spin : undefined}>
        <g transform={`rotate(${deg ?? 0} 40 40)`} className={styles.arm}>
          <rect x="37" y="10" width="6" height="32" rx="3" />
          <circle cx="40" cy="40" r="6" />
        </g>
      </g>
    </svg>
  );
}

function Body({ live, controls, shaft }: { readonly live: PartLive; readonly controls: PartControls; readonly shaft?: MotorShaft | undefined }) {
  const { t, i18n } = useTranslation("parts");
  switch (live.kind) {
    case "servo": {
      const { angle, pulseUs, warning } = live.state;
      // 0° points left, 180° right: the arm turns over the top, as seen from above the horn.
      const rot = angle === null ? 0 : angle - 90;
      return (
        <>
          <svg viewBox="0 0 120 70" className={styles.drawing} aria-hidden="true">
            <rect x="35" y="40" width="50" height="26" rx="4" className={styles.body} />
            <path d="M15 62 A45 45 0 0 1 105 62" className={styles.scale} />
            <g transform={`rotate(${rot} 60 50)`} className={styles.arm}>
              <rect x="56" y="12" width="8" height="40" rx="4" />
              <circle cx="60" cy="50" r="7" />
            </g>
          </svg>
          <p className={styles.reading}>{angle === null ? t("sim.servo.waiting") : t("sim.servo.angle", { angle: Math.round(angle), us: pulseUs ?? 0 })}</p>
          {warning && warning !== "no-signal" && <p className={styles.warn}>{t(`sim.servo.${warning}`)}</p>}
        </>
      );
    }
    case "motor": {
      // With a followed shaft, what it does now (it speeds up, coasts, brakes); else, what is asked.
      const { basis } = live.state;
      const { mode, currentMa } = shaft ?? live.state;
      const rpm = Math.round((shaft ?? live.state).rpm);
      const { onLoad } = controls;
      const off = live.powered === false;
      const seconds = rpm === 0 ? 0 : 60 / Math.abs(rpm);
      return (
        <>
          <svg viewBox="0 0 80 80" className={styles.drawing} aria-hidden="true">
            <g
              className={styles.wheel}
              style={seconds ? { animationDuration: `${seconds}s`, animationDirection: rpm < 0 ? "reverse" : "normal" } : { animation: "none" }}
            >
              <circle cx="40" cy="40" r="32" className={styles.tyre} />
              {[0, 60, 120].map((a) => (
                <rect key={a} x="38" y="12" width="4" height="56" transform={`rotate(${a} 40 40)`} className={styles.spoke} />
              ))}
            </g>
          </svg>
          <p className={styles.reading}>
            {off ? t("sim.motor.noPower") : t(`sim.motor.${mode}`, { rpm: Math.abs(rpm) })}
            {rpm !== 0 && mode !== "cw" && mode !== "ccw" ? ` · ${t("sim.motor.still", { rpm: Math.abs(rpm) })}` : ""}
          </p>
          <p className={styles.meta}>{t("sim.motor.current", { ma: Math.round(currentMa) })}</p>
          {onLoad ? <Load value={controls.load ?? 0} onChange={onLoad} /> : null}
          {basis !== "table" && <p className={styles.meta}>{t(`sim.motor.basis.${basis}`)}</p>}
        </>
      );
    }
    case "rgb": {
      const { r, g, b } = live.color;
      return (
        <>
          <svg viewBox="0 0 80 50" className={styles.drawing} role="img" aria-label={t("sim.rgb.label")}>
            <circle cx="40" cy="25" r="20" fill={`rgb(${r} ${g} ${b})`} className={styles.lens} />
          </svg>
          <p className={styles.reading}>{live.driven ? t("sim.rgb.mix", { r, g, b }) : t("sim.rgb.waiting")}</p>
          {live.common === "anode" ? <p className={styles.meta}>{t("sim.rgb.anode")}</p> : null}
        </>
      );
    }
    case "continuous": {
      const { pulseUs, warning, motor } = live.state;
      const rpm = Math.round((shaft ?? motor).rpm);
      return (
        <>
          <Dial rpm={rpm} />
          <p className={styles.reading}>
            {pulseUs === null
              ? t("sim.continuous.waiting")
              : rpm === 0
                ? t("sim.continuous.still", { us: pulseUs })
                : t("sim.continuous.turn", { side: t(rpm > 0 ? "sim.continuous.cw" : "sim.continuous.ccw"), rpm: Math.abs(rpm), us: pulseUs })}
          </p>
          {warning && warning !== "no-signal" && <p className={styles.warn}>{t(`sim.servo.${warning}`)}</p>}
          <p className={styles.meta}>{t("sim.continuous.noAngle")}</p>
        </>
      );
    }
    case "stepper": {
      if (live.half === null) return <p className={styles.meta}>{t("sim.stepper.notHere")}</p>;
      const deg = stepperDegrees(live.half, live.gear);
      const rpm = Math.round(Math.abs(stepperRpm(live.rate, live.gear)) * 10) / 10;
      const coils = ["A", "B", "C", "D"].filter((_, i) => (live.coils >> i) & 1);
      return (
        <>
          <Dial deg={deg} />
          <p className={styles.reading}>
            {t("sim.stepper.angle", { deg: Math.round(deg * 10) / 10, half: live.half })}
            {` · ${rpm ? t("sim.stepper.turning", { rpm }) : t("sim.stepper.still")}`}
          </p>
          <p className={styles.meta}>{t("sim.stepper.coils", { list: coils.join(", ") || t("sim.stepper.none") })}</p>
          {live.powered ? null : <p className={styles.warn}>{t("sim.stepper.noPower")}</p>}
          {live.problem === "fast" || live.problem === "order" ? <p className={styles.warn}>{t(`sim.stepper.${live.problem}`)}</p> : null}
          {live.lost > 0 ? <p className={styles.warn}>{t("sim.stepper.lost", { n: live.lost })}</p> : null}
          <p className={styles.meta}>{t(live.gear === "real" ? "sim.stepper.gearReal" : "sim.stepper.gearIdeal")}</p>
        </>
      );
    }
    case "battery":
      return (
        <>
          <p className={styles.reading} data-on={live.on || undefined}>
            {live.on ? t("sim.battery.on", { volts: live.volts.toLocaleString(i18n.language) }) : t("sim.battery.off")}
          </p>
          {controls.onSwitch ? (
            <button type="button" className={styles.sound} aria-pressed={live.on} onClick={controls.onSwitch}>
              {t(live.on ? "sim.battery.toOff" : "sim.battery.toOn")}
            </button>
          ) : null}
        </>
      );
    case "relay":
      return (
        <>
          <svg viewBox="0 0 100 50" className={styles.drawing} aria-hidden="true">
            <circle cx="20" cy="30" r="4" className={styles.contact} />
            <circle cx="80" cy="30" r="4" className={styles.contact} />
            <line x1="20" y1="30" x2={live.closed ? 80 : 74} y2={live.closed ? 30 : 10} className={live.closed ? styles.closed : styles.open} />
          </svg>
          <p className={styles.reading} data-on={live.closed || undefined}>
            {live.closed === null ? t("sim.relay.unknown") : live.closed ? t("sim.relay.closed") : t("sim.relay.open")}
          </p>
        </>
      );
    case "buzzer":
      return <Buzzer live={live} />;
    case "strip":
      return (
        <>
          <ol className={styles.strip} aria-label={t("sim.strip.label", { n: live.leds.length })}>
            {live.leds.map((c, i) => (
              <li
                // biome-ignore lint: a strip's LEDs are positions
                key={i}
                style={{ background: `rgb(${scale(c.r)} ${scale(c.g)} ${scale(c.b)})` }}
                title={`${i}: ${c.r}, ${c.g}, ${c.b}`}
              />
            ))}
          </ol>
          <p className={styles.reading}>
            {live.frames === 0 ? t("sim.strip.waiting") : t("sim.strip.frames", { n: live.frames, ma: stripCurrentMa(live.leds) })}
          </p>
          {live.problem && <p className={styles.warn}>{t(`sim.strip.${live.problem as "high" | "bit" | "gap" | "partial"}`, { ns: live.problemNs, bits: live.problemNs })}</p>}
        </>
      );
    case "distance":
      return (
        <>
          <Slider
            label={t("sim.distance.label")}
            min={1}
            max={450}
            step={1}
            value={controls.cm ?? 100}
            unit="cm"
            onChange={(v) => controls.onCm?.(v)}
          />
          <p className={styles.reading}>
            {live.echoUs === null ? t("sim.distance.waiting") : t("sim.distance.echo", { us: live.echoUs, cm: live.cm ?? 0 })}
          </p>
          {live.outOfRange && <p className={styles.warn}>{t("sim.distance.range")}</p>}
          {live.shortTriggers > 0 && <p className={styles.warn}>{t("sim.distance.short", { n: live.shortTriggers })}</p>}
        </>
      );
    case "light": {
      const vcc = controls.vcc ?? 5;
      const lux = controls.lux ?? 100;
      const volts = vcc * (10_000 / (10_000 + Math.min(1e6, 10_000 * (Math.max(lux, 1e-9) / 10) ** -0.7)));
      return (
        <>
          <Slider label={t("sim.light.label")} min={0} max={1000} step={1} value={lux} unit="lux" onChange={(v) => controls.onLux?.(v)} />
          <LightCurve vcc={vcc} lux={lux} />
          <p className={styles.reading}>{t("sim.light.volts", { v: volts.toFixed(2), lux: Math.round(luxFromVolts(volts, vcc)) })}</p>
        </>
      );
    }
    case "keypad":
      return <Keypad pressed={live.pressed} scanning={live.scanning} onKey={controls.onKey} />;
    case "led":
    case "none":
      return <p className={styles.meta}>{t("sim.none")}</p>;
  }
}

/** The load on a motor's shaft; it is kept with the run (Shafts), so two views of a motor share it. */
function Load({ value, onChange }: { readonly value: number; readonly onChange: (v: number) => void }) {
  const { t } = useTranslation("parts");
  const pct = Math.round(value * 100);
  return (
    <>
      <Slider
        label={t("sim.motor.load")}
        min={0}
        max={100}
        step={5}
        value={pct}
        unit="%"
        onChange={(v) => {
          onChange(v / 100);
        }}
      />
      {pct === 100 ? <p className={styles.warn}>{t("sim.motor.stalled")}</p> : null}
    </>
  );
}

/** Colours of a strip are often dim (brightness limited): stretch them so they show on screen. */
const scale = (v: number) => (v === 0 ? 0 : Math.round(60 + (v / 255) * 195));

function Buzzer({ live }: { readonly live: Extract<PartLive, { kind: "buzzer" }> }) {
  const { t } = useTranslation("parts");
  const [sound, setSound] = useState(false);
  const { sounding, hz, note } = live.state;
  useTone(sounding ? hz : null, sound);
  return (
    <>
      <svg viewBox="0 0 80 60" className={styles.drawing} aria-hidden="true">
        <circle cx="30" cy="30" r="20" className={styles.body} />
        <circle cx="30" cy="30" r="4" className={styles.contact} />
        {sounding && [8, 16, 24].map((d) => <path key={d} d={`M${52 + d / 2} ${18 - d / 4} q ${6 + d / 3} 12 0 ${24 + d / 2}`} className={styles.wave} />)}
      </svg>
      <p className={styles.reading} data-on={sounding || undefined}>
        {sounding ? t("sim.buzzer.on", { hz: Math.round(hz ?? 0) }) : t("sim.buzzer.off")}
      </p>
      {note && <p className={styles.meta}>{t(`sim.buzzer.${note}`)}</p>}
      <button type="button" className={styles.sound} aria-pressed={sound} onClick={() => setSound((s) => !s)}>
        {sound ? t("sim.buzzer.mute") : t("sim.buzzer.unmute")}
      </button>
    </>
  );
}

function Slider(props: {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly unit: string;
  readonly onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className={styles.slider}>
      <label htmlFor={id}>{props.label}</label>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
      <output htmlFor={id}>
        {props.value} {props.unit}
      </output>
    </div>
  );
}

/** The LDR model's curve (volts at the pin over light), with the slider's point on it. */
function LightCurve({ vcc, lux }: { readonly vcc: number; readonly lux: number }) {
  const v = (l: number) => vcc * (10_000 / (10_000 + Math.min(1e6, 10_000 * (Math.max(l, 1e-9) / 10) ** -0.7)));
  const pts = Array.from({ length: 41 }, (_, i) => {
    const l = (i / 40) * 1000;
    return `${(i / 40) * 200},${60 - (v(l) / vcc) * 56}`;
  }).join(" ");
  return (
    <svg viewBox="-4 0 208 64" className={styles.curve} aria-hidden="true">
      <polyline points={pts} className={styles.curveLine} />
      <circle cx={(lux / 1000) * 200} cy={60 - (v(lux) / vcc) * 56} r="4" className={styles.curveDot} />
    </svg>
  );
}

function Keypad({ pressed, scanning, onKey }: { readonly pressed: string; readonly scanning: boolean; readonly onKey?: ((index: number) => void) | undefined }) {
  const { t } = useTranslation("parts");
  const keys = KEYPAD_KEYS.flat() as string[];
  const release = () => onKey?.(-1);
  return (
    <>
      <div className={styles.keypad} role="group" aria-label={t("sim.keypad.label")}>
        {keys.map((k, i) => (
          <button
            key={k}
            type="button"
            aria-pressed={pressed === k}
            onPointerDown={() => onKey?.(i)}
            onPointerUp={release}
            onPointerLeave={(e) => e.buttons && release()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onKey?.(i);
              }
            }}
            onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && release()}
          >
            {k}
          </button>
        ))}
      </div>
      <p className={styles.meta}>{scanning ? t("sim.keypad.scanning") : t("sim.keypad.idle")}</p>
    </>
  );
}
