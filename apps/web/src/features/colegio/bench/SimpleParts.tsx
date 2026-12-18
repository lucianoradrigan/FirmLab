import { useTranslation } from "react-i18next";
import styles from "./Bench.module.css";

// Etapa 24.2: the three simplest parts, drawn for Colegio: an LED that glows as bright as its pin
// says, a button to hold down, and a knob to turn.

const FILL = { red: "#e5484d", yellow: "#f5c400", green: "#30a46c" } as const;

export function LedView({ name, color, brightness }: { readonly name: string; readonly color: keyof typeof FILL; readonly brightness: number }) {
  const { t } = useTranslation("colegio");
  const pct = Math.round(brightness * 100);
  return (
    <figure className={styles.part} aria-label={name}>
      <svg viewBox="0 0 60 80" className={styles.drawing} aria-hidden="true">
        {brightness > 0 && <circle cx="30" cy="28" r="26" fill={FILL[color]} opacity={0.15 + brightness * 0.35} />}
        <path d="M14 44 V24 a16 16 0 0 1 32 0 V44 z" fill={FILL[color]} opacity={0.25 + brightness * 0.75} stroke="currentColor" strokeWidth="1.5" />
        <rect x="11" y="44" width="38" height="5" rx="1" fill={FILL[color]} stroke="currentColor" strokeWidth="1.5" />
        <path d="M22 49 V76 M38 49 V70" stroke="currentColor" strokeWidth="2" />
      </svg>
      <p className={styles.reading} role="status">
        {pct === 0 ? t("bench.led.off") : pct === 100 ? t("bench.led.on") : t("bench.led.dim", { pct })}
      </p>
      <figcaption className={styles.name}>{name}</figcaption>
    </figure>
  );
}

export function ButtonView({ name, pressed, onPress }: { readonly name: string; readonly pressed: boolean; readonly onPress: (down: boolean) => void }) {
  const { t } = useTranslation("colegio");
  return (
    <figure className={styles.part} aria-label={name}>
      <button
        type="button"
        className={styles.push}
        aria-pressed={pressed}
        onPointerDown={(e) => {
          // Keep the press while the pointer slides off the button (not every pointer can be captured).
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // a synthetic or already released pointer: the press still counts
          }
          onPress(true);
        }}
        onPointerUp={() => onPress(false)}
        onPointerCancel={() => onPress(false)}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            onPress(true);
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") onPress(false);
        }}
      >
        {t("bench.button.press")}
      </button>
      <p className={styles.reading}>{pressed ? t("bench.button.down") : t("bench.button.up")}</p>
      <figcaption className={styles.name}>{name}</figcaption>
    </figure>
  );
}

export function KnobView({ name, value, onChange }: { readonly name: string; readonly value: number; readonly onChange: (v: number) => void }) {
  const { t } = useTranslation("colegio");
  const turn = (value / 1023) * 270 - 135;
  return (
    <figure className={styles.part} aria-label={name}>
      <svg viewBox="0 0 60 60" className={styles.drawing} aria-hidden="true">
        <circle cx="30" cy="30" r="24" className={styles.knob} />
        <line x1="30" y1="30" x2="30" y2="10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" transform={`rotate(${turn} 30 30)`} />
      </svg>
      <label className={styles.slider}>
        <span>{t("bench.knob.turn")}</span>
        <input type="range" min={0} max={1023} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </label>
      <p className={styles.reading}>{t("bench.knob.reading", { volts: ((value / 1023) * 5).toFixed(1) })}</p>
      <figcaption className={styles.name}>{name}</figcaption>
    </figure>
  );
}
