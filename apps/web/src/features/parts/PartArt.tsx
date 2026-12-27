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
  "lcd-16x2-i2c": "tft",
};

/** Línea P, P5: a small power board seen from above: its header, its chip, and what sets it apart. */
const powerBoard = (more: React.ReactNode) => (
  <>
    <rect x="18" y="8" width="84" height="74" rx="5" className={styles.fill} />
    {[0, 1, 2, 3].map((i) => (
      <circle key={i} cx={39 + i * 14} cy="16" r="3.2" className={styles.accent} />
    ))}
    <rect x="50" y="32" width="20" height="16" rx="2" className={styles.ink} />
    {more}
  </>
);
const usb = (x: number) => <rect x={x} y="62" width="26" height="20" rx="4" className={styles.soft} />;
const cellPlug = (x: number) => <rect x={x} y="64" width="18" height="14" rx="2" className={styles.ring} />;
const coil = <circle cx="86" cy="40" r="9" className={styles.soft} />;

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

/** Línea P, P2: a motor seen from its shaft, with its driver's board and the wires between them. */
const motor = (shape: React.ReactNode) => (
  <>
    <rect x="6" y="28" width="34" height="34" rx="3" className={styles.fill} />
    <rect x="15" y="38" width="16" height="14" rx="2" className={styles.ink} />
    <path d="M40 38 h16 M40 45 h16 M40 52 h16" className={styles.zig} />
    {shape}
  </>
);

/** Línea P, P3: a small breakout from above: its header, and what sets it apart. */
const board = (more: React.ReactNode) => (
  <>
    <rect x="18" y="10" width="84" height="70" rx="5" className={styles.fill} />
    {[0, 1, 2, 3].map((i) => (
      <circle key={i} cx={39 + i * 14} cy="18" r="3.2" className={styles.accent} />
    ))}
    {more}
  </>
);
const chip = (x = 48, y = 38, w = 24, h = 20) => <rect x={x} y={y} width={w} height={h} rx="2" className={styles.ink} />;
const screws = (x: number, y: number, n = 2) => (
  <>
    <rect x={x} y={y} width={n * 18} height="18" rx="2" className={styles.accent} />
    {Array.from({ length: n }, (_, i) => (
      <circle key={i} cx={x + 9 + i * 18} cy={y + 9} r="5" className={styles.fill} />
    ))}
  </>
);

const DRAWINGS: Readonly<Record<string, React.ReactNode>> = {
  ds18b20: (
    <>
      <path d="M36 44 v-10 a24 24 0 0 1 48 0 v10 z" className={styles.fill} />
      <path d="M44 34 h32" className={styles.zig} />
      <path d="M48 44 v42 M60 44 v42 M72 44 v42" className={styles.zig} />
    </>
  ),
  sht31: board(
    <>
      {chip(46, 36, 28, 28)}
      <circle cx="60" cy="50" r="6" className={styles.soft} />
    </>,
  ),
  bh1750: board(
    <>
      {chip(42, 40, 36, 20)}
      <rect x="54" y="45" width="12" height="10" className={styles.accent} />
      <path d="M60 32 v-6 M44 34 l-4 -5 M76 34 l4 -5" className={styles.zig} />
    </>,
  ),
  vl53l0x: board(
    <>
      {chip(36, 38, 48, 22)}
      <circle cx="48" cy="49" r="6" className={styles.accent} />
      <circle cx="72" cy="49" r="6" className={styles.soft} />
      <path d="M48 66 v10 M72 76 v-10" className={styles.zig} />
    </>,
  ),
  ads1115: board(
    <>
      {chip(48, 32)}
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={39 + i * 14} cy="70" r="3.2" className={styles.soft} />
      ))}
      <path d="M39 66 v-4 h14 v-10 M81 66 v-4 h-14 v-10" className={styles.zig} />
    </>,
  ),
  ds3231: board(
    <>
      {chip(26, 36, 22, 34)}
      <circle cx="76" cy="52" r="20" className={styles.soft} />
      <path d="M76 40 v12 l9 6" className={styles.zig} />
    </>,
  ),
  ina219: board(
    <>
      {chip(26, 34, 20, 16)}
      <rect x="64" y="34" width="28" height="12" rx="2" className={styles.soft} />
      {screws(42, 56)}
    </>,
  ),
  ina226: board(
    <>
      {chip(50, 30, 20, 16)}
      <rect x="28" y="34" width="14" height="10" rx="2" className={styles.soft} />
      {screws(42, 56)}
    </>,
  ),
  hx711: (
    <>
      <rect x="22" y="6" width="54" height="34" rx="4" className={styles.fill} />
      <rect x="36" y="14" width="26" height="14" rx="2" className={styles.ink} />
      <path d="M70 34 q16 4 12 20" className={styles.zig} />
      <rect x="8" y="54" width="104" height="24" rx="3" className={styles.soft} />
      <circle cx="53" cy="66" r="8" className={styles.ink} />
      <circle cx="67" cy="66" r="8" className={styles.ink} />
    </>
  ),
  max6675: (
    <>
      <rect x="40" y="4" width="40" height="44" rx="4" className={styles.fill} />
      <rect x="50" y="10" width="20" height="14" rx="2" className={styles.ink} />
      {screws(42, 28)}
      <path d="M51 48 q-4 16 8 22 M69 48 q6 14 -6 22" className={styles.zig} />
      <circle cx="60" cy="76" r="8" className={styles.accent} />
    </>
  ),
  "ntc-10k": board(
    <>
      <path d="M52 74 v-20 M68 74 v-20" className={styles.zig} />
      <circle cx="60" cy="46" r="13" className={styles.soft} />
      <circle cx="60" cy="46" r="4" className={styles.accent} />
    </>,
  ),
  "acs712-5a": board(
    <>
      {chip(28, 38, 22, 24)}
      <path d="M50 44 h10 M50 56 h10" className={styles.zig} />
      <rect x="62" y="32" width="26" height="36" rx="2" className={styles.accent} />
      <circle cx="75" cy="42" r="6" className={styles.fill} />
      <circle cx="75" cy="58" r="6" className={styles.fill} />
    </>,
  ),
  "rotary-encoder": (
    <>
      <rect x="24" y="12" width="72" height="70" rx="4" className={styles.fill} />
      <circle cx="60" cy="46" r="26" className={styles.soft} />
      <circle cx="60" cy="46" r="17" className={styles.ink} />
      <rect x="58.5" y="31" width="3" height="10" className={styles.fill} />
      <path d="M86 28 a32 32 0 0 1 4 26 l-6 -5 M90 54 l5 -7" className={styles.zig} />
    </>
  ),
  joystick: (
    <>
      <rect x="24" y="8" width="72" height="76" rx="4" className={styles.fill} />
      <circle cx="60" cy="46" r="24" className={styles.soft} />
      <circle cx="60" cy="46" r="13" className={styles.ink} />
      <path d="M60 18 v-5 M60 74 v5 M32 46 h-5 M88 46 h5" className={styles.zig} />
    </>
  ),
  "pir-hc-sr501": (
    <>
      <rect x="22" y="58" width="76" height="12" rx="2" className={styles.fill} />
      <path d="M32 58 a28 34 0 0 1 56 0 z" className={styles.soft} />
      <path d="M46 57 q2 -20 10 -30 M74 57 q-2 -20 -10 -30 M60 57 v-32 M36 44 h48" className={styles.zig} />
      <path d="M52 70 v12 M60 70 v12 M68 70 v12" className={styles.zig} />
    </>
  ),
  "fsr-402": (
    <>
      <circle cx="38" cy="45" r="26" className={styles.fill} />
      <circle cx="38" cy="45" r="18" className={styles.ink} />
      <path d="M64 40 h42 M64 50 h42" className={styles.zig} />
      <rect x="92" y="34" width="16" height="22" rx="2" className={styles.accent} />
    </>
  ),
  "limit-switch": (
    <>
      <rect x="22" y="36" width="76" height="34" rx="3" className={styles.fill} />
      <path d="M26 36 v-6 L98 20" className={styles.zig} />
      <rect x="48" y="28" width="8" height="8" className={styles.accent} />
      <circle cx="40" cy="58" r="4" className={styles.ink} />
      <circle cx="80" cy="58" r="4" className={styles.ink} />
      <path d="M32 70 v12 M60 70 v12 M88 70 v12" className={styles.zig} />
    </>
  ),
  "hall-a3144": (
    <>
      <rect x="22" y="22" width="38" height="28" rx="3" className={styles.ink} />
      <path d="M30 50 v32 M41 50 v32 M52 50 v32" className={styles.zig} />
      <rect x="80" y="14" width="22" height="22" className={styles.accent} />
      <rect x="80" y="36" width="22" height="22" className={styles.soft} />
      <path d="M66 28 q6 8 0 16" className={styles.zig} />
    </>
  ),
  tcrt5000: (
    <>
      <rect x="34" y="8" width="52" height="32" rx="3" className={styles.fill} />
      <circle cx="48" cy="38" r="8" className={styles.accent} />
      <circle cx="72" cy="38" r="8" className={styles.ink} />
      <path d="M50 50 L60 72 L70 50" className={styles.zig} />
      <rect x="14" y="76" width="92" height="6" className={styles.soft} />
      <rect x="48" y="76" width="24" height="6" className={styles.ink} />
    </>
  ),
  "soil-moisture": (
    <>
      <path d="M46 6 h28 v52 l-14 22 l-14 -22 z" className={styles.fill} />
      <rect x="53" y="12" width="14" height="9" className={styles.ink} />
      <path d="M12 46 h32 M76 46 h32" className={styles.zig} />
      <path d="M22 58 h8 M34 68 h6 M82 66 h8 M94 56 h6 M20 76 h8 M88 78 h8" className={styles.zig} />
    </>
  ),
  "mq-2": (
    <>
      <rect x="22" y="62" width="76" height="16" rx="2" className={styles.accent} />
      <rect x="32" y="50" width="56" height="12" className={styles.ink} />
      <rect x="35" y="16" width="50" height="34" rx="4" className={styles.soft} />
      <path d="M43 24 h34 M43 32 h34 M43 40 h34 M51 18 v30 M60 18 v30 M69 18 v30" className={styles.zig} />
    </>
  ),
  inmp441: board(
    <>
      {chip(44, 36, 32, 24)}
      <circle cx="52" cy="48" r="4" className={styles.fill} />
      <path d="M26 48 h3 M33 42 v12 M38 38 v20 M82 38 v20 M87 42 v12 M91 48 h3" className={styles.zig} />
    </>,
  ),
  "apds-9960": board(
    <>
      {chip(46, 34, 28, 14)}
      <circle cx="53" cy="41" r="3" className={styles.accent} />
      <circle cx="66" cy="41" r="4" className={styles.soft} />
      <path d="M36 66 h48 M42 60 l-6 6 l6 6 M78 60 l6 6 l-6 6" className={styles.zig} />
    </>,
  ),
  max30102: board(
    <>
      {chip(42, 32, 36, 22)}
      <circle cx="51" cy="43" r="4.5" className={styles.accent} />
      <rect x="60" y="37" width="12" height="12" rx="1" className={styles.soft} />
      <path d="M26 70 h20 l5 -8 l7 14 l5 -6 h31" className={styles.zig} />
    </>,
  ),
  // Línea P, P3, lote 4
  ili9341: (
    <>
      <rect x="32" y="3" width="56" height="86" rx="4" className={styles.fill} />
      <rect x="37" y="11" width="46" height="66" className={styles.ink} />
      <rect x="43" y="22" width="13" height="24" className={styles.accent} />
      <rect x="63" y="22" width="13" height="24" className={styles.accent} />
      <rect x="43" y="58" width="24" height="8" className={styles.soft} />
    </>
  ),
  max7219: (
    <>
      <rect x="22" y="8" width="76" height="76" rx="4" className={styles.fill} />
      {[0x66, 0xff, 0xff, 0xff, 0x7e, 0x3c, 0x18, 0x00].flatMap((row, y) =>
        Array.from({ length: 8 }, (_, x) => <circle key={`${x}${y}`} cx={29 + x * 8.9} cy={15 + y * 8.9} r="3.2" className={(row >> (7 - x)) & 1 ? styles.accent : styles.soft} />),
      )}
    </>
  ),
  tm1637: (
    <>
      <rect x="8" y="20" width="104" height="52" rx="4" className={styles.fill} />
      <rect x="15" y="27" width="90" height="38" rx="2" className={styles.ink} />
      {[21, 41, 66, 86].map((x) => (
        <g key={x}>
          <rect x={x} y="32" width="13" height="3" className={styles.accent} />
          <rect x={x} y="44.5" width="13" height="3" className={styles.accent} />
          <rect x={x} y="57" width="13" height="3" className={styles.accent} />
          <rect x={x + 10} y="32" width="3" height="28" className={styles.accent} />
        </g>
      ))}
      <circle cx="60" cy="40" r="2" className={styles.accent} />
      <circle cx="60" cy="52" r="2" className={styles.accent} />
    </>
  ),
  "74hc595": (
    <>
      <rect x="28" y="16" width="64" height="26" rx="3" className={styles.ink} />
      <path d="M35 42 v8 M42 42 v8 M49 42 v8 M56 42 v8 M64 42 v8 M71 42 v8 M78 42 v8 M85 42 v8 M35 16 v-8 M42 16 v-8 M49 16 v-8 M56 16 v-8 M64 16 v-8 M71 16 v-8 M78 16 v-8 M85 16 v-8" className={styles.zig} />
      {Array.from({ length: 8 }, (_, i) => (
        <circle key={i} cx={18 + i * 12} cy="70" r="5" className={i === 2 || i === 5 ? styles.accent : styles.soft} />
      ))}
    </>
  ),
  sn65hvd230: board(
    <>
      {chip(47, 30, 26, 18)}
      <path d="M30 60 h14 l6 -6 h12 l6 6 h22 M30 68 h14 l6 6 h12 l6 -6 h22" className={styles.zig} />
    </>,
  ),
  max485: board(
    <>
      {chip(47, 28, 26, 16)}
      <path d="M28 58 q8 -10 16 0 t16 0 t16 0 t16 0 M28 66 q8 10 16 0 t16 0 t16 0 t16 0" className={styles.zig} />
    </>,
  ),
  rfm95w: (
    <>
      <rect x="20" y="40" width="58" height="42" rx="3" className={styles.fill} />
      <rect x="31" y="48" width="36" height="26" rx="2" className={styles.soft} />
      <path d="M86 78 V30" className={styles.zig} />
      <circle cx="86" cy="26" r="5" className={styles.accent} />
      <path d="M76 36 a14 14 0 0 1 0 -20 M96 36 a14 14 0 0 0 0 -20 M69 42 a23 23 0 0 1 0 -32 M103 42 a23 23 0 0 0 0 -32" className={styles.zig} />
    </>
  ),
  "neo-6m": (
    <>
      <rect x="10" y="44" width="50" height="38" rx="3" className={styles.fill} />
      {chip(23, 53, 24, 20)}
      <rect x="74" y="50" width="34" height="32" rx="2" className={styles.soft} />
      <circle cx="91" cy="66" r="4" className={styles.accent} />
      <path d="M60 64 h14" className={styles.zig} />
      <path d="M22 14 l12 12 M28 8 l12 12 l-6 6 l-12 -12 z M84 40 a14 14 0 0 1 14 0 M78 32 a24 24 0 0 1 26 0" className={styles.zig} />
    </>
  ),
  // Línea P, P3, lote 3
  drv8833: (
    <>
      <rect x="42" y="30" width="36" height="32" rx="3" className={styles.fill} />
      {chip(51, 39, 18, 14)}
      {[20, 100].map((x) => (
        <g key={x}>
          <circle cx={x} cy="46" r="15" className={styles.soft} />
          <circle cx={x} cy="46" r="4" className={styles.accent} />
          <path d={x < 60 ? "M35 42 h7 M35 50 h7" : "M78 42 h7 M78 50 h7"} className={styles.zig} />
        </g>
      ))}
    </>
  ),
  l298n: (
    <>
      <rect x="22" y="8" width="76" height="74" rx="4" className={styles.fill} />
      <rect x="38" y="14" width="44" height="34" rx="2" className={styles.ink} />
      <path d="M46 16 v30 M53 16 v30 M60 16 v30 M67 16 v30 M74 16 v30" className={styles.zig} />
      <rect x="40" y="62" width="40" height="16" rx="2" className={styles.accent} />
      <rect x="25" y="30" width="9" height="26" rx="2" className={styles.accent} />
      <rect x="86" y="30" width="9" height="26" rx="2" className={styles.accent} />
    </>
  ),
  drv8825: motor(
    <>
      <rect x="56" y="16" width="58" height="58" rx="8" className={styles.fill} />
      <circle cx="85" cy="45" r="16" className={styles.soft} />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x="84" y="24" width="2" height="5" className={styles.ink} transform={`rotate(${i * 30} 85 45)`} />
      ))}
      <circle cx="85" cy="45" r="5" className={styles.accent} />
    </>,
  ),
  tmc2209: motor(
    <>
      <rect x="56" y="16" width="58" height="58" rx="8" className={styles.fill} />
      <circle cx="85" cy="45" r="16" className={styles.soft} />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x="84" y="24" width="2" height="5" className={styles.ink} transform={`rotate(${i * 30} 85 45)`} />
      ))}
      <circle cx="85" cy="45" r="5" className={styles.accent} />
    </>,
  ),
  "solenoid-5v": (
    <>
      <rect x="24" y="26" width="58" height="38" rx="2" className={styles.fill} />
      <rect x="32" y="31" width="42" height="28" className={styles.accent} />
      <path d="M39 31 v28 M46 31 v28 M53 31 v28 M60 31 v28 M67 31 v28" className={styles.zig} />
      <rect x="82" y="41" width="26" height="8" rx="2" className={styles.soft} />
      <rect x="10" y="38" width="14" height="14" rx="2" className={styles.soft} />
    </>
  ),
  "water-pump-5v": (
    <>
      <rect x="14" y="40" width="50" height="34" rx="8" className={styles.fill} />
      <rect x="64" y="36" width="22" height="42" rx="5" className={styles.soft} />
      <path d="M75 36 v-18 q0 -8 9 -8 h10" className={styles.zig} />
      <path d="M102 14 q8 12 0 16 q-8 -4 0 -16 z" className={styles.accent} />
      <circle cx="75" cy="57" r="6" className={styles.ink} />
    </>
  ),
  "fan-4wire": (
    <>
      <rect x="22" y="8" width="76" height="76" rx="8" className={styles.fill} />
      <circle cx="60" cy="46" r="33" className={styles.soft} />
      {[0, 51, 103, 154, 206, 257, 309].map((a) => (
        <path key={a} d="M60 46 q4 -16 -4 -30 q14 2 14 18 z" className={styles.ink} transform={`rotate(${a} 60 46)`} />
      ))}
      <circle cx="60" cy="46" r="9" className={styles.accent} />
    </>
  ),
  max98357a: (
    <>
      <rect x="10" y="26" width="38" height="38" rx="3" className={styles.fill} />
      {chip(20, 37, 18, 16)}
      <circle cx="84" cy="45" r="27" className={styles.soft} />
      <circle cx="84" cy="45" r="19" className={styles.ink} />
      <circle cx="84" cy="45" r="7" className={styles.accent} />
      <path d="M48 41 h9 M48 49 h9" className={styles.zig} />
    </>
  ),
  "stepper-nema17": motor(
    <>
      <rect x="56" y="16" width="58" height="58" rx="8" className={styles.fill} />
      <circle cx="85" cy="45" r="16" className={styles.soft} />
      <circle cx="85" cy="45" r="5" className={styles.accent} />
      {[62, 108].flatMap((x) => [22, 68].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.5" className={styles.ink} />))}
    </>,
  ),
  "encoder-motor": motor(
    <>
      <rect x="56" y="27" width="7" height="36" rx="2" className={styles.accent} />
      <rect x="63" y="30" width="30" height="30" rx="3" className={styles.fill} />
      <rect x="93" y="28" width="16" height="34" rx="3" className={styles.soft} />
      <rect x="109" y="43" width="9" height="4" className={styles.ink} />
    </>,
  ),
  "esc-brushless": motor(
    <>
      <circle cx="86" cy="45" r="28" className={styles.fill} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <rect key={a} x="83" y="22" width="6" height="13" rx="2" className={styles.soft} transform={`rotate(${a} 86 45)`} />
      ))}
      <circle cx="86" cy="45" r="6" className={styles.accent} />
    </>,
  ),
  "bus-servo": motor(
    <>
      <rect x="56" y="14" width="52" height="62" rx="6" className={styles.fill} />
      <circle cx="82" cy="34" r="15" className={styles.soft} />
      <circle cx="82" cy="34" r="4" className={styles.accent} />
    </>,
  ),
  mosfet: (
    <>
      <rect x="38" y="6" width="44" height="22" rx="2" className={styles.soft} />
      <circle cx="60" cy="16" r="5" className={styles.ink} />
      <rect x="36" y="28" width="48" height="30" rx="3" className={styles.fill} />
      {[46, 60, 74].map((x) => (
        <rect key={x} x={x - 2} y="58" width="4" height="28" className={styles.accent} />
      ))}
    </>
  ),
  as5600: (
    <>
      <rect x="30" y="50" width="60" height="26" rx="4" className={styles.fill} />
      <ellipse cx="60" cy="30" rx="26" ry="9" className={styles.soft} />
      <path d="M34 30 v8 a26 9 0 0 0 52 0 v-8" className={styles.soft} />
      <path d="M60 21 v18" className={styles.zig} />
      <path d="M22 26 a40 14 0 0 1 20 -14" className={styles.zig} />
    </>
  ),
  pca9685: (
    <>
      <rect x="8" y="22" width="104" height="48" rx="4" className={styles.fill} />
      <rect x="46" y="32" width="28" height="12" rx="2" className={styles.ink} />
      {Array.from({ length: 16 }, (_, i) => (
        <rect key={i} x={14 + i * 5.9} y="54" width="3.4" height="10" className={styles.accent} />
      ))}
    </>
  ),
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
  // Línea P, P5
  "cell-18650": (
    <>
      <rect x="8" y="24" width="104" height="42" rx="4" className={styles.soft} />
      <rect x="16" y="30" width="80" height="30" rx="6" className={styles.fill} />
      <rect x="96" y="38" width="6" height="14" rx="2" className={styles.accent} />
      <path d="M28 45 h12 M78 45 h12 M84 39 v12" className={styles.zig} />
    </>
  ),
  "usb-c-5v": powerBoard(usb(47)),
  mcp73831: powerBoard(<>{usb(24)}{cellPlug(72)}</>),
  tp4056: powerBoard(<>{usb(47)}<circle cx="32" cy="36" r="4" className={styles.accent} /><circle cx="32" cy="48" r="4" className={styles.ring} /></>),
  bq24074: powerBoard(<>{usb(22)}{cellPlug(54)}{cellPlug(78)}</>),
  bq25895: powerBoard(<>{usb(22)}{cellPlug(54)}{cellPlug(78)}{coil}</>),
  bq25887: powerBoard(<>{usb(22)}<rect x="56" y="64" width="34" height="14" rx="2" className={styles.ring} />{coil}</>),
  "dw01a-protection": powerBoard(<><rect x="22" y="66" width="24" height="12" className={styles.soft} /><rect x="74" y="66" width="24" height="12" className={styles.soft} /></>),
  bq76920: powerBoard(<rect x="34" y="62" width="52" height="16" rx="2" className={styles.ring} />),
  max17048: powerBoard(cellPlug(51)),
  hy2213: powerBoard(<rect x="34" y="64" width="52" height="13" rx="2" className={styles.soft} />),
  ap2112k: powerBoard(null),
  tps63020: powerBoard(coil),
  tps61023: powerBoard(coil),
  stusb4500: powerBoard(usb(47)),
  bq51013b: (
    <>
      <circle cx="46" cy="50" r="36" className={styles.ring} />
      <circle cx="46" cy="50" r="27" className={styles.ring} />
      <circle cx="46" cy="50" r="18" className={styles.ring} />
      <rect x="74" y="8" width="38" height="28" rx="3" className={styles.fill} />
      <rect x="86" y="16" width="14" height="12" rx="2" className={styles.ink} />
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
