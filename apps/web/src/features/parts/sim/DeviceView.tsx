import type { ModuleRun } from "@firmlab/pack-schema/module";
import type { DeviceState } from "@firmlab/sim-core/parts";
import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import styles from "./parts-sim.module.css";
import { Slider } from "./Slider";

// Línea P, P2: a catalogue's device while the program runs. What it can be told and what it shows come
// from the part's sheet (module.json, simulation.run), so a new part needs no code here.

type Show = ModuleRun["shows"][number];
type Control = NonNullable<ModuleRun["controls"]>[number];

export function DeviceView({ run, state, knobs, onKnob }: {
  readonly run: ModuleRun;
  readonly state: DeviceState | null;
  readonly knobs?: Readonly<Record<string, number>> | undefined;
  readonly onKnob?: ((id: string, value: number) => void) | undefined;
}) {
  const { t, i18n } = useTranslation("parts");
  const lang = i18n.language.startsWith("es") ? "es" : "en";
  return (
    <div className={styles.device}>
      {state ? run.shows.map((s) => <Shown key={s.id} show={s} value={state[s.id]} lang={lang} />) : <p className={styles.meta}>{t("sim.device.waiting")}</p>}
      {onKnob ? run.controls?.map((c) => <Knob key={c.id} control={c} value={knobs?.[c.id] ?? c.value} lang={lang} onChange={(v) => onKnob(c.id, v)} />) : null}
    </div>
  );
}

function Knob({ control: c, value, lang, onChange }: { readonly control: Control; readonly value: number; readonly lang: "en" | "es"; readonly onChange: (v: number) => void }) {
  const id = useId();
  if (!c.choices) return <Slider label={c.label[lang]} min={c.min} max={c.max} step={c.step} value={value} unit={c.unit} onChange={onChange} />;
  return (
    <div className={styles.choice}>
      <label htmlFor={id}>{c.label[lang]}</label>
      <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {c.choices.map((x, i) => (
          <option key={x.en} value={c.min + i * c.step}>
            {x[lang]}
          </option>
        ))}
      </select>
    </div>
  );
}

function Shown({ show, value, lang }: { readonly show: Show; readonly value: DeviceState[string] | undefined; readonly lang: "en" | "es" }) {
  const { t, i18n } = useTranslation("parts");
  const label = show.label[lang];
  if (value === undefined) return null;
  if (show.as === "oled") return <Dots label={label} px={String(value)} width={128} />;
  if (show.as === "tft") return <Colours label={label} px={String(value)} />;
  if (show.as === "matrix") return <Dots label={label} px={String(value)} width={8} />;
  if (show.as === "lcd" || show.as === "segments")
    return (
      <p className={show.as === "lcd" ? styles.lcd : styles.segments}>
        <span className={styles.hidden}>{label}: </span>
        {String(value)}
      </p>
    );
  if (show.as === "dial" && typeof value === "number")
    return (
      <>
        <svg viewBox="0 0 80 80" className={styles.drawing} aria-hidden="true">
          <circle cx="40" cy="40" r="34" className={styles.body} />
          <g transform={`rotate(${value} 40 40)`}>
            <rect x="37" y="10" width="6" height="32" rx="3" className={styles.hand} />
            <circle cx="40" cy="40" r="6" className={styles.hand} />
          </g>
        </svg>
        <Row label={label} text={`${value.toLocaleString(i18n.language, { maximumFractionDigits: 1 })}°`} />
      </>
    );
  const text =
    typeof value === "boolean" ? t(value ? "sim.device.yes" : "sim.device.no") : typeof value === "number" ? `${value.toLocaleString(i18n.language, { maximumFractionDigits: show.digits ?? 2 })}${show.unit ? ` ${show.unit}` : ""}` : String(value);
  return <Row label={label} text={show.words?.[text]?.[lang] ?? text} />;
}

function Row({ label, text }: { readonly label: string; readonly text: string }) {
  return (
    <p className={styles.shown}>
      <span>{label}</span> <b>{text}</b>
    </p>
  );
}

/** A colour picture of 120 × 160 dots, each in RGB565 as four hexadecimal digits. */
function Colours({ label, px }: { readonly label: string; readonly px: string }) {
  const { t } = useTranslation("parts");
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(120, 160);
    for (let i = 0; i < 120 * 160; i++) {
      const v = Number.parseInt(px.slice(i * 4, i * 4 + 4) || "0", 16);
      image.data.set([((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31, 255], i * 4);
    }
    ctx.putImageData(image, 0, 0);
  }, [px]);
  return <canvas ref={ref} width={120} height={160} role="img" aria-label={`${label}: ${t(px ? "sim.device.drawing" : "sim.device.blank")}`} className={styles.tft} />;
}

/** A picture of one bit per dot, in hexadecimal, rows from the top, the leftmost dot in each byte's top bit. */
function Dots({ label, px, width }: { readonly label: string; readonly px: string; readonly width: number }) {
  const { t } = useTranslation("parts");
  const ref = useRef<HTMLCanvasElement>(null);
  const height = width === 128 ? 64 : 8;
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(width, height);
    for (let i = 0; i < width * height; i++) {
      const byte = Number.parseInt(px.slice((i >> 3) * 2, (i >> 3) * 2 + 2) || "0", 16);
      const on = (byte >> (7 - (i & 7))) & 1;
      image.data.set(on ? [207, 232, 255, 255] : [8, 12, 18, 255], i * 4);
    }
    ctx.putImageData(image, 0, 0);
  }, [px, width, height]);
  const lit = /[^0]/.test(px);
  return <canvas ref={ref} width={width} height={height} role="img" aria-label={`${label}: ${t(lit ? "sim.device.drawing" : "sim.device.blank")}`} className={width === 128 ? styles.oled : styles.matrix} />;
}
