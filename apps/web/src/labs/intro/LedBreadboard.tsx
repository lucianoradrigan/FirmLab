import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import styles from "./intro.module.css";

interface LedBreadboardProps {
  readonly body: RefObject<SVGPathElement | null>;
  readonly glow: RefObject<SVGCircleElement | null>;
  readonly dutyText: RefObject<SVGTextElement | null>;
}

/**
 * Lesson 02's breadboard: GPIO 4 → 220 Ω → LED → GND. Whoever runs the firmware (the simulated
 * logic or the emulator) lights the LED through the refs, frame by frame, without re-rendering.
 */
export function LedBreadboard({ body, glow, dutyText }: LedBreadboardProps) {
  const { t } = useTranslation("labs-intro");
  return (
  <div className={styles.breadboard} dir="ltr">
    <svg viewBox="0 0 520 170" role="img" aria-label={t("led.diagram")}>
      <rect
        x="6"
        y="6"
        width="508"
        height="158"
        rx="10"
        fill="var(--surface)"
        stroke="var(--line)"
      />
      <line
        x1="20"
        y1="24"
        x2="500"
        y2="24"
        stroke="var(--danger)"
        strokeWidth="2"
        opacity=".6"
      />
      <line
        x1="20"
        y1="148"
        x2="500"
        y2="148"
        stroke="var(--gnd)"
        strokeWidth="2"
        opacity=".8"
      />
      {Array.from({ length: 24 }, (_, c) =>
        Array.from({ length: 5 }, (_, r) => (
          <circle
            key={`${c}-${r}`}
            cx={30 + c * 20}
            cy={50 + r * 18}
            r="2.2"
            fill="var(--line)"
          />
        )),
      )}
      <text x="22" y="164" className={styles.label}>
        {t("led.gndRail")}
      </text>
      <path
        d="M30 50 V20 H6"
        fill="none"
        stroke="var(--copper)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <text x="38" y="40" className={`${styles.label} ${styles.strong}`}>
        GPIO 4
      </text>
      <path d="M30 86 H150" stroke="var(--muted)" strokeWidth="2" />
      <rect
        x="70"
        y="78"
        width="44"
        height="16"
        rx="6"
        fill="var(--copper-soft)"
        stroke="var(--copper)"
      />
      <rect x="80" y="78" width="4" height="16" fill="var(--danger)" />
      <rect x="88" y="78" width="4" height="16" fill="var(--danger)" />
      <rect x="96" y="78" width="4" height="16" fill="var(--gnd)" />
      <rect x="104" y="78" width="4" height="16" fill="var(--pad)" />
      <text x="70" y="112" className={styles.label}>
        220 Ω
      </text>
      <path d="M30 50 V86" stroke="var(--copper)" strokeWidth="3" />
      <path d="M150 86 V70 M190 86 V148" stroke="var(--muted)" strokeWidth="2" />
      <circle ref={glow} cx="170" cy="58" r="26" fill="var(--danger)" opacity="0" />
      <path
        ref={body}
        d="M156 70 V52 a14 14 0 0 1 28 0 V70 Z"
        fill="var(--danger)"
        opacity=".35"
        stroke="var(--danger)"
        strokeWidth="1.5"
      />
      <path
        d="M150 86 V70 H158 M190 86 V70 H182"
        fill="none"
        stroke="var(--muted)"
        strokeWidth="2"
      />
      <text x="200" y="62" className={styles.label}>
        {t("led.legs")}
      </text>
      <text ref={dutyText} x="200" y="80" className={styles.label} />
    </svg>
  </div>
  );
}
