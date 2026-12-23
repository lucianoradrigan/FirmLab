// Línea T, T4.2: the radios of the course's boards, each number with where it comes from. What could
// not be opened to check is marked verified: false, and the page says «por verificar».
import type { Cite, RadioProfile, RadioProfileId } from "./channel.ts";
import { loraAirtimeUs, type LoraMode, loraSensitivity } from "./lora.ts";

const S3 = "ESP32-S3 Series Datasheet v2.2";
const RFM = "RFM95/96/97/98(W) datasheet V1.0 (HopeRF)";
const IEEE: Cite = { what: "preamble, headers and the size of the test packet", where: "IEEE Std 802.11 (not opened: to be checked)", verified: false };
const BT: Cite = { what: "packet fields and the 37-byte test packet", where: "Bluetooth Core Specification, Vol 6 (not opened: to be checked)", verified: false };
/** Illustrative: no data sheet gives them. */
const NOISE_FIGURE_DB = 7;
const SLOPE_DB = 1;
const WIFI_CAPTURE_DB = 10;

/** 802.11b long preamble and PLCP header. */
const DSSS_PREAMBLE_US = 192;
/** Data frame around the application's bytes: MAC header and FCS (28), LLC/SNAP (8), IP and UDP (28). */
export const WIFI_OVERHEAD = 64;
/** ESP-NOW v1.0: MAC header 24, category 1, organisation 3, random 4, element header 7, FCS 4. */
export const ESPNOW_OVERHEAD = 43;
/** BLE, a write: L2CAP header 4 and ATT opcode and handle 3, inside the PDU. */
const ATT_OVERHEAD = 7;

const dsss = (bytes: number, overhead: number) => DSSS_PREAMBLE_US + 8 * (bytes + overhead);
/** 802.11n, 20 MHz, MCS7, 800 ns guard: 260 bits a symbol of 4 µs, after 36 µs of preamble. */
const mcs7 = (bytes: number) => 36 + 4 * Math.ceil((16 + 8 * (bytes + WIFI_OVERHEAD) + 6) / 260);
const pdu = (bytes: number) => 2 + ATT_OVERHEAD + bytes + 3;

const wifiB = {
  freqHz: 2_412_000_000,
  bandwidthHz: 20_000_000,
  txDbm: 21,
  noiseFigureDb: NOISE_FIGURE_DB,
  sensitivityDbm: -98.4,
  perAtSensitivity: 0.08,
  refBytes: 1024,
  slopeDb: SLOPE_DB,
  captureDb: WIFI_CAPTURE_DB,
  listens: true,
} as const;
const wifiBCite: readonly Cite[] = [
  { what: "21 dBm at 802.11b, 1 Mbps", where: `${S3}, Table 6-2`, verified: true },
  { what: "-98.4 dBm at 802.11b, 1 Mbps", where: `${S3}, Table 6-4`, verified: true },
  { what: "the sensitivity is at 8 % PER for 802.11b", where: `${S3}, Section 6.1.2`, verified: true },
];

export const PROFILES: Readonly<Record<Exclude<RadioProfileId, "lora">, RadioProfile>> = {
  "wifi-b-1m": { id: "wifi-b-1m", ...wifiB, airtimeUs: (b) => dsss(b, WIFI_OVERHEAD), cite: [...wifiBCite, IEEE] },
  "wifi-n-mcs7": {
    ...wifiB,
    id: "wifi-n-mcs7",
    txDbm: 18.5,
    sensitivityDbm: -74.2,
    perAtSensitivity: 0.1,
    refBytes: 4096,
    airtimeUs: mcs7,
    cite: [
      { what: "18.5 dBm at 802.11n, HT20, MCS7", where: `${S3}, Table 6-2`, verified: true },
      { what: "-74.2 dBm at 802.11n, HT20, MCS7", where: `${S3}, Table 6-4`, verified: true },
      { what: "the sensitivity is at 10 % PER for 802.11g/n", where: `${S3}, Section 6.1.2`, verified: true },
      IEEE,
    ],
  },
  "espnow-1m": {
    id: "espnow-1m",
    ...wifiB,
    airtimeUs: (b) => dsss(b, ESPNOW_OVERHEAD),
    cite: [...wifiBCite, { what: "1 Mbps by default, and the 43 bytes around the data", where: "ESP-IDF Programming Guide, ESP-NOW, Frame Format", verified: true }, IEEE],
  },
  "ble-1m": {
    id: "ble-1m",
    freqHz: 2_402_000_000,
    bandwidthHz: 1_000_000,
    txDbm: 0,
    noiseFigureDb: NOISE_FIGURE_DB,
    sensitivityDbm: -97.5,
    perAtSensitivity: 0.308,
    refBytes: 37,
    slopeDb: SLOPE_DB,
    captureDb: 9,
    listens: false,
    // Preamble 1, access address 4 and the PDU with its CRC, 8 µs a byte.
    airtimeUs: (b) => 8 * (1 + 4 + pdu(b)),
    cite: [
      { what: "-97.5 dBm at 30.8 % PER, and co-channel C/I of 9 dB, LE 1 Mbps", where: `${S3}, Table 6-12`, verified: true },
      { what: "0 dBm: the typical value of the power range, which goes from -24 to 20 dBm", where: `${S3}, Table 6-8`, verified: true },
      BT,
    ],
  },
  "ble-coded-125k": {
    id: "ble-coded-125k",
    freqHz: 2_402_000_000,
    bandwidthHz: 1_000_000,
    txDbm: 0,
    noiseFigureDb: NOISE_FIGURE_DB,
    sensitivityDbm: -104.5,
    perAtSensitivity: 0.308,
    refBytes: 37,
    slopeDb: SLOPE_DB,
    captureDb: 6,
    listens: false,
    // Preamble 80, access address 256, CI 16, TERM1 24, 64 µs a byte of PDU and CRC, TERM2 24.
    airtimeUs: (b) => 80 + 256 + 16 + 24 + 64 * pdu(b) + 24,
    cite: [
      { what: "-104.5 dBm at 30.8 % PER, and co-channel C/I of 6 dB, LE 125 Kbps", where: `${S3}, Table 6-14`, verified: true },
      { what: "0 dBm: the typical value of the power range, which goes from -24 to 20 dBm", where: `${S3}, Table 6-10`, verified: true },
      BT,
    ],
  },
};

/** The IM-V2's RFM95W at 915 MHz; null for a mode whose sensitivity the data sheet leaves out. */
export function loraProfile(m: LoraMode): RadioProfile | null {
  const sensitivityDbm = loraSensitivity(m);
  if (sensitivityDbm === null) return null;
  return {
    id: "lora",
    freqHz: 915_000_000,
    bandwidthHz: m.bandwidthHz,
    txDbm: 13,
    noiseFigureDb: NOISE_FIGURE_DB,
    sensitivityDbm,
    perAtSensitivity: 0.01,
    refBytes: 64,
    slopeDb: SLOPE_DB,
    captureDb: 6,
    listens: false,
    airtimeUs: (b) => loraAirtimeUs(m, b),
    cite: [
      { what: "sensitivity by SF and bandwidth, higher bands, and 6 dB of co-channel rejection", where: `${RFM}, Table 56`, verified: true },
      { what: "1 % PER with 64 bytes, at 13 dBm", where: `${RFM}, Section 2.4.5`, verified: true },
      { what: "time on the air", where: `${RFM}, Section 4.1.1.7`, verified: true },
      { what: "the low data rate optimisation in that formula", where: "SX1276 datasheet (not opened: to be checked)", verified: false },
    ],
  };
}
