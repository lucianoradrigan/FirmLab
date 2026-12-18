import { useTranslation } from "react-i18next";
import styles from "./Colegio.module.css";

// Etapa 26.6: the schematic's symbols, each with a small drawing and what it means, without jargon.

const INK = { stroke: "currentColor", strokeWidth: 2, fill: "none", strokeLinecap: "round" } as const;

const DRAW: Readonly<Record<string, React.ReactNode>> = {
  power: (
    <>
      <path d="M30 40 V18 M20 18 H40" {...INK} />
      <text x="30" y="12" textAnchor="middle" fontSize="9" fill="currentColor">
        +5V
      </text>
    </>
  ),
  ground: <path d="M30 10 V26 M18 26 H42 M23 32 H37 M27 38 H33" {...INK} />,
  resistor: <path d="M30 4 V14 M24 14 H36 V36 H24 Z M30 36 V46" {...INK} />,
  led: <path d="M30 4 V16 M20 16 H40 L30 32 Z M20 32 H40 M30 32 V46 M42 18 L50 10 M46 24 L54 16" {...INK} />,
  button: <path d="M8 30 H22 M38 30 H52 M22 20 H38 M30 20 V12" {...INK} />,
  label: <path d="M6 24 L14 16 H54 V32 H14 Z" {...INK} />,
  board: <path d="M14 8 H46 V42 H14 Z M6 16 H14 M6 26 H14 M46 16 H54 M46 26 H54" {...INK} />,
  nc: <path d="M14 25 H34 M30 21 L38 29 M38 21 L30 29" {...INK} />,
};

const ORDER = ["board", "power", "ground", "resistor", "led", "button", "label", "nc"] as const;

export function SymbolGuide() {
  const { t } = useTranslation("colegio");
  return (
    <section className={styles.symbols} aria-labelledby="symbols-title">
      <h3 id="symbols-title">{t("symbols.title")}</h3>
      <p>{t("symbols.intro")}</p>
      <dl>
        {ORDER.map((k) => (
          <div key={k} className={styles.symbol}>
            <dt>
              <svg viewBox="0 0 60 50" width="60" height="50" aria-hidden="true">
                {DRAW[k]}
              </svg>
              <span>{t(`symbols.${k}.name`)}</span>
            </dt>
            <dd>{t(`symbols.${k}.what`)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
