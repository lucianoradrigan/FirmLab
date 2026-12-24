import type { ModulePack } from "@firmlab/pack-schema/module";
import { PartIcon } from "@/ui/parts/PartIcon";
import type { PartName } from "@/ui/parts/registry";
import styles from "./PartPage.module.css";

// Etapa 23.3: a part's own drawing for its page and its card: FirmLab's drawings of the parts of
// Etapa 23 (simple outlines, drawn here), or the parts library's icon for the older ones.

const ICON: Readonly<Record<string, PartName>> = {
  led: "led",
  "led-rgb": "rgb-led",
  button: "button",
  potentiometer: "knob",
  ssd1306: "tft",
  "microsd-spi": "card",
  st7789: "tft",
  rc522: "reader",
  mcp3008: "meter",
};

export function PartArt({ module, size = 120 }: { readonly module: ModulePack; readonly size?: number }) {
  const art = DRAWINGS[module.id];
  if (art)
    return (
      <svg viewBox="0 0 120 90" width={size} height={(size * 3) / 4} className={styles.art} aria-hidden="true">
        {art}
      </svg>
    );
  return <PartIcon name={ICON[module.id] ?? "sensor"} size={size} />;
}

const DRAWINGS: Readonly<Record<string, React.ReactNode>> = {
  servo: (
    <>
      <rect x="22" y="34" width="76" height="40" rx="5" className={styles.fill} />
      <rect x="14" y="44" width="92" height="8" rx="3" className={styles.fill} />
      <circle cx="40" cy="34" r="12" className={styles.soft} />
      <rect x="34" y="8" width="12" height="40" rx="6" className={styles.accent} />
      <circle cx="40" cy="34" r="4" className={styles.ink} />
    </>
  ),
  "dc-motor": (
    <>
      <rect x="10" y="30" width="54" height="34" rx="6" className={styles.fill} />
      <rect x="64" y="38" width="18" height="18" className={styles.soft} />
      <circle cx="94" cy="47" r="20" className={styles.tyre} />
      <circle cx="94" cy="47" r="5" className={styles.accent} />
    </>
  ),
  "stepper-28byj48": (
    <>
      <rect x="6" y="26" width="42" height="42" rx="3" className={styles.fill} />
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={13 + i * 9} cy="34" r="3" className={styles.accent} />
      ))}
      <path d="M48 40 h14 M48 46 h14 M48 52 h14" className={styles.zig} />
      <circle cx="88" cy="46" r="26" className={styles.soft} />
      <circle cx="88" cy="36" r="6" className={styles.ink} />
      <rect x="86" y="14" width="4" height="22" rx="2" className={styles.accent} />
    </>
  ),
  "servo-continuous": (
    <>
      <rect x="22" y="38" width="76" height="38" rx="5" className={styles.fill} />
      <circle cx="44" cy="34" r="20" className={styles.soft} />
      <circle cx="44" cy="34" r="4" className={styles.ink} />
      <path d="M28 12 A26 26 0 0 1 66 20" className={styles.zig} />
      <path d="M60 12 l7 9 l-11 1 z" className={styles.accent} />
    </>
  ),
  "lipo-1s": (
    <>
      <rect x="12" y="27" width="84" height="36" rx="6" className={styles.fill} />
      {[0].map((i) => (
        <rect key={i} x="20" y={34+i * 14} width="60" height="10" rx="3" className={styles.soft} />
      ))}
      <rect x="84" y="27" width="6" height="36" className={styles.accent} />
      <path d="M96 40 h20 M96 50 h20" className={styles.zig} />
    </>
  ),
  "lipo-2s": (
    <>
      <rect x="12" y="20" width="84" height="50" rx="6" className={styles.fill} />
      {[0, 1].map((i) => (
        <rect key={i} x="20" y={27+i * 14} width="60" height="10" rx="3" className={styles.soft} />
      ))}
      <rect x="84" y="20" width="6" height="50" className={styles.accent} />
      <path d="M96 40 h20 M96 50 h20" className={styles.zig} />
    </>
  ),
  "lipo-3s": (
    <>
      <rect x="12" y="13" width="84" height="64" rx="6" className={styles.fill} />
      {[0, 1, 2].map((i) => (
        <rect key={i} x="20" y={20+i * 14} width="60" height="10" rx="3" className={styles.soft} />
      ))}
      <rect x="84" y="13" width="6" height="64" className={styles.accent} />
      <path d="M96 40 h20 M96 50 h20" className={styles.zig} />
    </>
  ),
  "buck-5v": (
    <>
      <rect x="14" y="16" width="92" height="58" rx="4" className={styles.fill} />
      <rect x="26" y="28" width="22" height="26" rx="2" className={styles.ink} />
      <rect x="56" y="28" width="28" height="28" rx="4" className={styles.soft} />
      <circle cx="70" cy="42" r="8" className={styles.accent} />
      <path d="M2 30 h12 M2 60 h12 M106 30 h12 M106 60 h12" className={styles.zig} />
    </>
  ),
  "battery-3aa": (
    <>
      <rect x="10" y="12" width="92" height="66" rx="4" className={styles.fill} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x="18" y={18 + i * 19} width="66" height="15" rx="4" className={styles.soft} />
          <rect x="18" y={18 + i * 19} width="16" height="15" rx="4" className={styles.accent} />
        </g>
      ))}
      <rect x="90" y="34" width="8" height="20" rx="2" className={styles.ink} />
      <path d="M102 40 h14 M102 50 h14" className={styles.zig} />
    </>
  ),
  relay: (
    <>
      <rect x="14" y="14" width="92" height="62" rx="4" className={styles.fill} />
      <rect x="24" y="24" width="44" height="40" rx="3" className={styles.accent} />
      {[0, 1, 2].map((i) => (
        <rect key={i} x="80" y={26 + i * 14} width="16" height="10" className={styles.soft} />
      ))}
    </>
  ),
  "buzzer-active": (
    <>
      <circle cx="60" cy="45" r="32" className={styles.fill} />
      <circle cx="60" cy="45" r="6" className={styles.ink} />
      <text x="60" y="86" className={styles.label}>
        +
      </text>
    </>
  ),
  "buzzer-passive": (
    <>
      <circle cx="60" cy="45" r="32" className={styles.fill} />
      <circle cx="60" cy="45" r="6" className={styles.ink} />
      <circle cx="60" cy="45" r="20" className={styles.ring} />
    </>
  ),
  "ws2812b-strip": (
    <>
      <rect x="4" y="32" width="112" height="26" rx="3" className={styles.fill} />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={12 + i * 27} y="37" width="16" height="16" rx="2" className={styles.accent} />
      ))}
    </>
  ),
  "hc-sr04": (
    <>
      <rect x="6" y="18" width="108" height="50" rx="4" className={styles.fill} />
      <circle cx="34" cy="43" r="18" className={styles.soft} />
      <circle cx="86" cy="43" r="18" className={styles.soft} />
      <circle cx="34" cy="43" r="9" className={styles.ink} />
      <circle cx="86" cy="43" r="9" className={styles.ink} />
    </>
  ),
  ldr: (
    <>
      <circle cx="60" cy="36" r="24" className={styles.fill} />
      <path d="M44 28 h32 M44 36 h32 M44 44 h32" className={styles.zig} />
      <path d="M52 60 v26 M68 60 v26" className={styles.zig} />
    </>
  ),
  "keypad-4x4": (
    <>
      <rect x="22" y="4" width="76" height="82" rx="4" className={styles.fill} />
      {Array.from({ length: 16 }, (_, i) => (
        <rect key={i} x={28 + (i % 4) * 17} y={10 + Math.floor(i / 4) * 19} width="13" height="15" rx="2" className={i % 4 === 3 ? styles.accent : styles.soft} />
      ))}
    </>
  ),
};
