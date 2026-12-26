import type { Board } from "../board";
import { type Catalog, pinFits, type SignalNeed, usablePins } from "../project-wiring";

// Etapa 26.2: each board's buses, where a part goes by default: the pins its maker documents for
// I²C, SPI and UART (the "Arduino" pins of the Uno and the NUCLEO, the Pi's GPIO2/3, SPI0 and UART0,
// the ESP32-S3's FSPI pins), else the first pins whose function the MCU pack lists. Pure.

export interface BusPins {
  readonly i2c?: { readonly sda: string; readonly scl: string };
  readonly spi?: { readonly mosi: string; readonly miso: string; readonly sck: string; readonly cs: readonly string[] };
  readonly uart?: { readonly tx: string; readonly rx: string };
}

/**
 * The documented defaults, by board. Sources: Arduino Uno Rev3 pinout (A4/A5 SDA/SCL, D10–D13 SPI,
 * D0/D1 UART); NUCLEO-G474RE user manual UM2505, Arduino connectors (D14/D15 = PB9/PB8 I2C1,
 * D11–D13 = PA7/PA6/PA5 SPI1, D10 = PB6); Raspberry Pi documentation, "GPIO and the 40-pin header"
 * (GPIO2/3 I2C1, GPIO10/9/11 SPI0 with CE0 GPIO8 and CE1 GPIO7, GPIO14/15 UART0); ESP32-S3 datasheet,
 * IO MUX (FSPID GPIO11, FSPIQ GPIO13, FSPICLK GPIO12, FSPICS0 GPIO10; U1TXD GPIO17, U1RXD GPIO18) and
 * the course's labs for I²C (GPIO8/9); IM-V2: its sensors' bus on J15 (GPIO42/GPIO2) and UART0 on J9.
 */
const DEFAULTS: Readonly<Record<string, BusPins>> = {
  "arduino-uno-r3": { i2c: { sda: "PC4", scl: "PC5" }, spi: { mosi: "PB3", miso: "PB4", sck: "PB5", cs: ["PB2"] }, uart: { tx: "PD1", rx: "PD0" } },
  "nucleo-g474re": { i2c: { sda: "PB9", scl: "PB8" }, spi: { mosi: "PA7", miso: "PA6", sck: "PA5", cs: ["PB6"] }, uart: { tx: "PC4", rx: "PC5" } },
  "raspberry-pi-5": { i2c: { sda: "GPIO2", scl: "GPIO3" }, spi: { mosi: "GPIO10", miso: "GPIO9", sck: "GPIO11", cs: ["GPIO8", "GPIO7"] }, uart: { tx: "GPIO14", rx: "GPIO15" } },
  "raspberry-pi-zero-2w": { i2c: { sda: "GPIO2", scl: "GPIO3" }, spi: { mosi: "GPIO10", miso: "GPIO9", sck: "GPIO11", cs: ["GPIO8", "GPIO7"] }, uart: { tx: "GPIO14", rx: "GPIO15" } },
  "esp32-s3-devkitc1": { i2c: { sda: "8", scl: "9" }, spi: { mosi: "11", miso: "13", sck: "12", cs: ["10"] }, uart: { tx: "17", rx: "18" } },
  "esp32-s3-wroom-1": { i2c: { sda: "8", scl: "9" }, spi: { mosi: "11", miso: "13", sck: "12", cs: ["10"] }, uart: { tx: "17", rx: "18" } },
  "im-v2": { i2c: { sda: "GPIO42", scl: "GPIO2" }, uart: { tx: "GPIO43", rx: "GPIO44" } },
};

/** The board's bus pins: its documented defaults where they are header pins, else found by function. */
export function busPins(board: Board, cat: Catalog): BusPins {
  const usable = usablePins(board);
  const ok = (pin: string | undefined) => pin !== undefined && usable.includes(pin);
  const d = DEFAULTS[board.id];
  const mcu = cat.mcu(board.mcu);
  const find = (need: SignalNeed, not: readonly string[] = []) => usable.find((p) => !not.includes(p) && pinFits(board, mcu, p, need) === "yes");
  const out: { i2c?: BusPins["i2c"]; spi?: BusPins["spi"]; uart?: BusPins["uart"] } = {};
  if (d?.i2c && ok(d.i2c.sda) && ok(d.i2c.scl)) out.i2c = d.i2c;
  else {
    const sda = find("i2c-sda");
    const scl = find("i2c-scl", sda ? [sda] : []);
    if (sda && scl) out.i2c = { sda, scl };
  }
  if (d?.spi && ok(d.spi.mosi) && ok(d.spi.miso) && ok(d.spi.sck)) out.spi = { ...d.spi, cs: d.spi.cs.filter(ok) };
  else {
    const mosi = find("spi-mosi");
    const miso = find("spi-miso", [mosi ?? ""]);
    const sck = find("spi-sck", [mosi ?? "", miso ?? ""]);
    if (mosi && miso && sck) out.spi = { mosi, miso, sck, cs: [] };
  }
  if (d?.uart && ok(d.uart.tx) && ok(d.uart.rx)) out.uart = d.uart;
  else {
    const tx = find("uart-tx");
    const rx = find("uart-rx", [tx ?? ""]);
    if (tx && rx) out.uart = { tx, rx };
  }
  return out;
}

/** The pins of a board's buses, so a plain GPIO part leaves them free while others remain. */
export function busPinSet(b: BusPins): ReadonlySet<string> {
  return new Set([b.i2c?.sda, b.i2c?.scl, b.spi?.mosi, b.spi?.miso, b.spi?.sck, ...(b.spi?.cs ?? []), b.uart?.tx, b.uart?.rx].filter((x): x is string => !!x));
}

/**
 * Etapa 26.2: the wires of a link between two boards, from their buses: UART crossed (TX to the
 * other's RX), I²C and SPI straight (SDA to SDA; MOSI to MOSI with the first chip select of the
 * controller to the peripheral's), none for a bus that needs a transceiver (CAN) or none at all
 * (Wi-Fi, BLE, ESP-NOW). The grounds are joined by the netlist.
 */
export function linkWires(cat: Catalog, fromId: string, toId: string, bus: string): { from: string; to: string }[] {
  const a = cat.board(fromId);
  const b = cat.board(toId);
  if (!a || !b) return [];
  const pa = busPins(a, cat);
  const pb = busPins(b, cat);
  if (bus === "uart" && pa.uart && pb.uart) return [{ from: pa.uart.tx, to: pb.uart.rx }, { from: pa.uart.rx, to: pb.uart.tx }];
  if (bus === "i2c" && pa.i2c && pb.i2c) return [{ from: pa.i2c.sda, to: pb.i2c.sda }, { from: pa.i2c.scl, to: pb.i2c.scl }];
  if (bus === "spi" && pa.spi && pb.spi) {
    const w = [{ from: pa.spi.mosi, to: pb.spi.mosi }, { from: pa.spi.miso, to: pb.spi.miso }, { from: pa.spi.sck, to: pb.spi.sck }];
    const [ca] = pa.spi.cs;
    const [cb] = pb.spi.cs;
    return ca && cb ? [...w, { from: ca, to: cb }] : w;
  }
  return [];
}
