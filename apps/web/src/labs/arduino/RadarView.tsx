import { useTranslation } from "react-i18next";
import styles from "./UnoParts.module.css";

const R = 90; // px for 150 cm
const FAR = 150;

/**
 * OBJ-02's radar: a half circle seen from above, 0° on the right and 180° on the left (as the servo
 * turns), with the last point measured at each angle and the beam where the servo points now.
 */
export function RadarView({ points, angle }: { readonly points: ReadonlyMap<number, number>; readonly angle: number | null }) {
  const { t } = useTranslation("parts");
  const xy = (deg: number, cm: number) => {
    const r = (Math.min(cm, FAR) / FAR) * R;
    const rad = (deg * Math.PI) / 180;
    return [100 + r * Math.cos(rad), 100 - r * Math.sin(rad)] as const;
  };
  const near = [...points].filter(([, cm]) => cm > 0 && cm < FAR - 5);
  const summary = near.length
    ? t("objects.radarSummary", { count: near.length, list: near.map(([a, cm]) => `${a}° ${cm} cm`).join(", ") })
    : t("objects.radarEmpty");
  return (
    <figure className={styles.radar}>
      <svg viewBox="0 0 200 108" role="img" aria-label={summary}>
        {[0.33, 0.66, 1].map((k) => (
          <path key={k} d={`M${100 - R * k} 100 A${R * k} ${R * k} 0 0 1 ${100 + R * k} 100`} className={styles.ring} />
        ))}
        <line x1="10" y1="100" x2="190" y2="100" className={styles.ring} />
        {angle !== null ? (() => {
          const [x, y] = xy(angle, FAR);
          return <line x1="100" y1="100" x2={x} y2={y} className={styles.beam} />;
        })() : null}
        {[...points].map(([a, cm]) => {
          if (cm <= 0) return null;
          const [x, y] = xy(a, cm);
          return <circle key={a} cx={x} cy={y} r={cm < FAR - 5 ? 3.2 : 1.6} className={cm < FAR - 5 ? styles.hit : styles.wall} />;
        })}
        <text x="100" y="107" className={styles.label}>
          {t("objects.radarScale")}
        </text>
      </svg>
      <figcaption>{summary}</figcaption>
    </figure>
  );
}
