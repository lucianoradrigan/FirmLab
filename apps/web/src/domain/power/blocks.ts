// Línea P, P5: the eight blocks of the power section: which circuit, which program and which
// documents each one uses. Universidad only: Colegio does not teach how to charge batteries.

export const SOURCES = {
  checklist: { title: "ESP32-S3 Hardware Design Guidelines, Schematic Checklist (Espressif)", url: "https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/schematic-checklist.html" },
  s3: { title: "ESP32-S3 Series Datasheet, table 5-6 (Espressif)", url: "https://www.espressif.com/sites/default/files/documentation/esp32-s3_datasheet_en.pdf" },
  ncr: { title: "NCR18650B, Version 13.11 R1 (Panasonic)", url: "https://www.batteryspace.com/prod-specs/NCR18650B.pdf" },
  p28a: { title: "INR-18650-P28A, V2 (Molicel)", url: "https://www.molicel.com/wp-content/uploads/INR18650P28A-V2-80093.pdf" },
  max17048: { title: "MAX17048/MAX17049 (Analog Devices)", url: "https://cdn.sparkfun.com/assets/b/b/2/c/b/MAX17048.pdf" },
  mcp73831: { title: "MCP73831/2, DS20001984H (Microchip)", url: "https://cdn.sparkfun.com/assets/2/c/c/5/a/MCP73831.pdf" },
  bq24074: { title: "BQ2407x, SLUS810N (Texas Instruments)", url: "https://www.ti.com/lit/ds/symlink/bq24074.pdf" },
  bq25887: { title: "BQ25887, SLUSD89B (Texas Instruments)", url: "https://www.ti.com/lit/ds/symlink/bq25887.pdf" },
  bq25895: { title: "BQ25895, SLUSC88C (Texas Instruments)", url: "https://www.ti.com/lit/ds/symlink/bq25895.pdf" },
  bq76920: { title: "BQ769x0, SLUSBK2I (Texas Instruments)", url: "https://www.ti.com/lit/ds/symlink/bq76920.pdf" },
  hy2213: { title: "HY2213, DS-HY2213-V05_EN (HYCON)", url: "https://www.hycontek.com/wp-content/uploads/DS-HY2213_EN.pdf" },
  stusb4500: { title: "STUSB4500, DS12499 Rev 8 (STMicroelectronics)", url: "https://www.st.com/resource/en/datasheet/stusb4500.pdf" },
  dw01a: { title: "DW01A, V1.0 (Hotchip / UMW)", url: "https://hmsemi.com/downfile/DW01A.PDF" },
  fs8205a: { title: "FS8205A, Rev. 1.2 (Fortune)", url: "https://www.ic-fortune.com/upload/Download/FS8205A-DS-12_EN.pdf" },
  bq51013b: { title: "BQ51013B, SLUSB62D (Texas Instruments)", url: "https://www.ti.com/lit/ds/symlink/bq51013b.pdf" },
  ap2112: { title: "AP2112 (Diodes Incorporated)", url: "https://www.diodes.com/assets/Datasheets/AP2112.pdf" },
  tps63020: { title: "TPS63020, SLVS916I (Texas Instruments)", url: "https://www.ti.com/lit/ds/symlink/tps63020.pdf" },
  tps61023: { title: "TPS61023, SLVSF14B (Texas Instruments)", url: "https://www.ti.com/lit/ds/symlink/tps61023.pdf" },
} as const;
export type SourceId = keyof typeof SOURCES;

export interface PowerBlock {
  readonly id: string;
  /** packs/circuits/<id>.json, in the order they are offered. */
  readonly circuits: readonly string[];
  readonly sources: readonly SourceId[];
}
export const BLOCKS = [
  { id: "adc", circuits: ["power-adc"], sources: ["checklist", "s3", "max17048"] },
  { id: "charge", circuits: ["power-charge"], sources: ["bq24074", "bq25887", "ncr"] },
  { id: "linear", circuits: ["power-linear"], sources: ["mcp73831", "ncr"] },
  { id: "fast", circuits: ["power-fast"], sources: ["bq25895", "stusb4500", "ncr", "p28a"] },
  { id: "balance", circuits: ["power-balance-2s", "power-balance-3s", "power-balance-hy2213"], sources: ["bq25887", "bq76920", "hy2213"] },
  { id: "protect", circuits: ["power-protect", "power-charge"], sources: ["dw01a", "fs8205a", "bq24074"] },
  { id: "qi", circuits: ["power-qi"], sources: ["bq51013b", "mcp73831"] },
  { id: "node", circuits: ["power-node"], sources: ["ap2112", "tps63020", "tps61023", "ncr"] },
] as const satisfies readonly PowerBlock[];
export type BlockId = (typeof BLOCKS)[number]["id"];

/** The safety notice every block carries: how many lines its text has. */
export const SAFETY = ["cell", "charger", "place", "damaged"] as const;

/** The block that explains each power part of the catalogue. */
const PART_BLOCK: Readonly<Record<string, BlockId>> = {
  "cell-18650": "charge",
  "usb-c-5v": "charge",
  mcp73831: "linear",
  tp4056: "linear",
  bq24074: "protect",
  bq25895: "fast",
  stusb4500: "fast",
  bq25887: "balance",
  bq76920: "balance",
  hy2213: "balance",
  "dw01a-protection": "protect",
  max17048: "adc",
  ap2112k: "node",
  tps63020: "node",
  tps61023: "node",
  bq51013b: "qi",
};
export const blockOf = (part: string): BlockId | undefined => PART_BLOCK[part];
export const POWER_PARTS = Object.keys(PART_BLOCK);
