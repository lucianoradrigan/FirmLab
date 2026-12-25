// Etapa 27.4: the RC522 reader module (NXP MFRC522) on SPI, with virtual ISO/IEC 14443 A cards
// (MIFARE Classic 1K) the student puts on the reader from the page. For the esp-labs RFID track,
// whose kit (kit/lib/rfid-kit) talks to the chip register by register.
//
// Sources, cited, not copied:
//  - NXP MFRC522 datasheet (rev. 3.9): section 8.1.2 (SPI: the address byte, read and write
//    sequences), section 9 (registers and their reset values), section 10 (commands: Idle, Mem,
//    CalcCRC, Transceive, MFAuthent, SoftReset), section 8.5 (the timer: TModeReg, TPrescalerReg,
//    TReloadReg) and the interrupt request registers (Set1/Set2 bits).
//  - ISO/IEC 14443-3 type A: REQA (26h, 7 bits), WUPA (52h), anticollision and SELECT of cascade
//    level 1 (93h), HLTA (50h 00h), CRC_A (polynomial x^16+x^12+x^5+1, preset 6363h), BCC.
//  - NXP MF1S50yyX (MIFARE Classic EV1 1K): READ (30h), WRITE (A0h, two steps), the value
//    operations (C0h, C1h, C2h, B0h), the 4-bit ACK (Ah) and NAK, 16 sectors × 4 blocks, the
//    sector trailer (key A, access bits, key B).
//
// What is modelled: the register file, the 64-byte FIFO, the interrupt bits, Transceive (with
// TxLastBits and RxLastBits), CalcCRC, MFAuthent (the key and UID are checked; the Crypto1 cipher
// itself is not run: after a good authentication the FIFO carries the card's plain bytes, as the
// chip delivers them to the host), SoftReset, the antenna (TxControlReg) and the timer, in the
// emulator's time: a card's answer comes after its bits at 106 kbit/s; silence ends with TimerIRq
// after TReload ticks. One card on the reader at a time: no collisions.
// The digital self test (AutoTestReg 1001b, then CalcCRC): the 64 bytes in the FIFO. How it starts is in the sheet's
// rev. 3.2, sections 9.2.4.7 and 18.3.1.4, opened. The bytes of version 2.0 are those the esp-labs kit cites from rev. 3.9,
// section 16.1.1: that revision could not be opened here, so they are to be verified against the sheet or a real chip.
// Not modelled: the analog settings (gain only changes the register),
// the IRQ pin, MIFARE Ultralight/DESFire, the access conditions (every block reads and writes after
// a good key, except block 0, which is read-only), the NRSTPD power-down pin.

import type { Clock } from "../sensors/timing.ts";
import type { SpiBusDevice } from "./bus-device.ts";

/** CRC_A of ISO/IEC 14443-3 (preset 6363h, reflected CCITT polynomial); low byte first on air. */
export function crcA(bytes: readonly number[], preset = 0x6363): number {
  let crc = preset;
  for (const b0 of bytes) {
    let b = (b0 ^ (crc & 0xff)) & 0xff;
    b = (b ^ (b << 4)) & 0xff;
    crc = ((crc >> 8) ^ (b << 8) ^ (b << 3) ^ (b >> 4)) & 0xffff;
  }
  return crc;
}

const withCrc = (bytes: readonly number[]): number[] => {
  const c = crcA(bytes);
  return [...bytes, c & 0xff, c >> 8];
};

const crcOk = (frame: readonly number[]): boolean =>
  frame.length >= 3 && crcA(frame.slice(0, -2)) === ((frame[frame.length - 2] ?? 0) | ((frame[frame.length - 1] ?? 0) << 8));

/** A virtual MIFARE Classic 1K card: 64 blocks of 16 bytes, a 4-byte UID. */
export interface VirtualCard {
  readonly name: string;
  readonly uid: readonly [number, number, number, number];
  readonly blocks: number[][];
}

const TRAILER = [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x07, 0x80, 0x69, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];

/** A blank card as it leaves the factory: transport keys FFFFFFFFFFFFh, block 0 with the UID. */
export function blankCard(name: string, uid: readonly [number, number, number, number]): VirtualCard {
  const bcc = uid[0] ^ uid[1] ^ uid[2] ^ uid[3];
  const blocks = Array.from({ length: 64 }, (_, i) => (i % 4 === 3 ? [...TRAILER] : new Array<number>(16).fill(0)));
  blocks[0] = [...uid, bcc, 0x08, 0x04, 0x00, 0, 0, 0, 0, 0, 0, 0, 0];
  return { name, uid, blocks };
}

/**
 * The cards on the page's tray. The UIDs are invented (F0h first: no manufacturer uses it), and
 * one card carries a name in block 4 so the "read" labs have something to show.
 */
export function virtualCards(): VirtualCard[] {
  const cards = [
    blankCard("Tarjeta A", [0xf0, 0x1a, 0x27, 0x01]),
    blankCard("Tarjeta B", [0xf0, 0x2b, 0x38, 0x02]),
    blankCard("Llavero", [0xf0, 0x3c, 0x49, 0x03]),
  ];
  const text = Array.from("FirmLab", (c) => c.charCodeAt(0));
  cards[0]!.blocks[4] = [...text, ...new Array<number>(16 - text.length).fill(0)];
  return cards;
}

type CardState = "idle" | "ready" | "active" | "halt";

interface Answer {
  readonly bytes: number[];
  /** Valid bits of the last byte, 0 = all 8. */
  readonly lastBits: number;
}

/** The card side of the air interface: one frame in, an answer or silence out. */
class CardSession {
  state: CardState = "idle";
  /** Woken from HALT by WUPA: an error sends it back to HALT, not IDLE (ISO/IEC 14443-3, 6.2). */
  private fromHalt = false;
  authSector: number | null = null;
  private pending: { op: number; block: number } | null = null;
  private transferValue: number | null = null;

  readonly card: VirtualCard;

  // Node runs this file with its types stripped (devices/server.ts): no parameter properties.
  constructor(card: VirtualCard) {
    this.card = card;
  }

  reset(): void {
    this.state = "idle";
    this.fromHalt = false;
    this.authSector = null;
    this.pending = null;
  }

  /** READY or ACTIVE and an unexpected frame: back to IDLE (or HALT), silent, crypto off. */
  private drop(): null {
    this.state = this.fromHalt ? "halt" : "idle";
    this.authSector = null;
    this.pending = null;
    this.transferValue = null;
    return null;
  }

  authenticate(keyType: number, block: number, key: readonly number[], uid: readonly number[]): boolean {
    if (this.state !== "active" || block < 0 || block > 63) return false;
    if (uid.some((b, i) => b !== this.card.uid[i])) return false;
    const trailer = this.card.blocks[(block | 3)] ?? TRAILER;
    const stored = keyType === 0x60 ? trailer.slice(0, 6) : trailer.slice(10, 16);
    if (key.some((b, i) => b !== stored[i])) return false;
    this.authSector = block >> 2;
    return true;
  }

  frame(bytes: readonly number[], txLastBits: number): Answer | null {
    const ack: Answer = { bytes: [0x0a], lastBits: 4 };
    const nak: Answer = { bytes: [0x04], lastBits: 4 };
    const b0 = bytes[0] ?? -1;
    if (txLastBits === 7 && bytes.length === 1) {
      const wake = b0 === 0x52;
      if ((b0 === 0x26 && this.state === "idle") || (wake && (this.state === "idle" || this.state === "halt"))) {
        this.fromHalt = this.state === "halt";
        this.state = "ready";
        this.authSector = null;
        return { bytes: [0x04, 0x00], lastBits: 0 };
      }
      // A card still selected from the last exchange (no HLTA) takes REQA/WUPA as an error.
      return this.state === "ready" || this.state === "active" ? this.drop() : null;
    }
    // The second step of WRITE or of a value operation.
    if (this.pending && this.state === "active") {
      const p = this.pending;
      this.pending = null;
      if (!crcOk(bytes)) return nak;
      const data = bytes.slice(0, -2);
      if (p.op === 0xa0) {
        if (data.length !== 16 || p.block === 0) return nak;
        this.card.blocks[p.block] = data;
        return ack;
      }
      const v = data.length >= 4 ? ((data[0] ?? 0) | ((data[1] ?? 0) << 8) | ((data[2] ?? 0) << 16) | ((data[3] ?? 0) << 24)) : 0;
      const current = valueOf(this.card.blocks[p.block] ?? []);
      if (current === null) return nak;
      this.transferValue = p.op === 0xc1 ? (current + v) | 0 : p.op === 0xc0 ? (current - v) | 0 : current;
      return null; // the card does not answer the value step
    }
    if (this.state === "ready" && b0 !== 0x93) return this.drop();
    if (b0 === 0x93 && this.state === "ready") {
      const nvb = bytes[1] ?? 0;
      const uidBcc = [...this.card.uid, this.card.uid[0] ^ this.card.uid[1] ^ this.card.uid[2] ^ this.card.uid[3]];
      if (nvb === 0x70) {
        if (!crcOk(bytes) || uidBcc.some((b, i) => b !== bytes[2 + i])) return this.drop();
        this.state = "active";
        return { bytes: withCrc([0x08]), lastBits: 0 };
      }
      const known = Math.max(0, (nvb >> 4) - 2);
      return { bytes: uidBcc.slice(known), lastBits: 0 };
    }
    if (b0 === 0x50 && (bytes[1] ?? -1) === 0x00 && this.state === "active") {
      this.state = "halt";
      this.authSector = null;
      return null;
    }
    if (this.state !== "active") return null;
    if (!crcOk(bytes)) return this.drop();
    const block = bytes[1] ?? 0;
    if (block > 63 || this.authSector !== block >> 2) {
      // MF1S50yyX, 8.4 (state diagram): a NAK in the authenticated state also leaves it.
      if (this.authSector !== null) this.drop();
      return nak;
    }
    switch (b0) {
      case 0x30:
        return { bytes: withCrc(this.card.blocks[block] ?? new Array<number>(16).fill(0)), lastBits: 0 };
      case 0xa0:
      case 0xc0:
      case 0xc1:
      case 0xc2:
        this.pending = { op: b0, block };
        return ack;
      case 0xb0: {
        if (this.transferValue === null) return nak;
        this.card.blocks[block] = valueBlock(this.transferValue, block);
        this.transferValue = null;
        return ack;
      }
      default:
        return nak;
    }
  }
}

/** A MIFARE value block: value, its complement, value, then the address four times. */
export function valueBlock(value: number, address: number): number[] {
  const v = [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >>> 24) & 0xff];
  const n = v.map((b) => ~b & 0xff);
  return [...v, ...n, ...v, address, ~address & 0xff, address, ~address & 0xff];
}

function valueOf(block: readonly number[]): number | null {
  const v = (i: number) => (block[i] ?? 0) | ((block[i + 1] ?? 0) << 8) | ((block[i + 2] ?? 0) << 16) | ((block[i + 3] ?? 0) << 24);
  const a = v(0);
  return a === v(8) && (a ^ v(4)) === -1 ? a : null;
}

// Registers (datasheet section 9).
const R = {
  Command: 0x01, ComIEn: 0x02, DivIEn: 0x03, ComIrq: 0x04, DivIrq: 0x05, Error: 0x06, Status1: 0x07, Status2: 0x08,
  FIFOData: 0x09, FIFOLevel: 0x0a, WaterLevel: 0x0b, Control: 0x0c, BitFraming: 0x0d, Coll: 0x0e, Mode: 0x11,
  TxMode: 0x12, RxMode: 0x13, TxControl: 0x14, TxASK: 0x15, TxSel: 0x16, RxSel: 0x17, RxThreshold: 0x18, Demod: 0x19,
  CRCResultH: 0x21, CRCResultL: 0x22, ModWidth: 0x24, RFCfg: 0x26, GsN: 0x27, CWGsP: 0x28, ModGsP: 0x29, TMode: 0x2a,
  TPrescaler: 0x2b, TReloadH: 0x2c, TReloadL: 0x2d, Version: 0x37,
} as const;

const RESET: Readonly<Record<number, number>> = {
  [R.Command]: 0x20, [R.ComIEn]: 0x80, [R.ComIrq]: 0x14, [R.Status1]: 0x21, [R.WaterLevel]: 0x08, [R.Control]: 0x10,
  [R.Coll]: 0x80, [R.Mode]: 0x3f, [R.TxControl]: 0x80, [R.TxSel]: 0x10, [R.RxSel]: 0x84, [R.RxThreshold]: 0x84,
  [R.Demod]: 0x4d, [R.CRCResultH]: 0xff, [R.CRCResultL]: 0xff, [R.ModWidth]: 0x26, [R.RFCfg]: 0x48, [R.GsN]: 0x88,
  [R.CWGsP]: 0x20, [R.ModGsP]: 0x20, [R.Version]: 0x92,
};

/** What a healthy version 2.0 chip leaves in the FIFO after its self test (see the header). */
const SELF_TEST = Array.from(
  [
    "00 eb 66 ba 57 bf 23 95 d0 e3 0d 3d 27 89 5c de",
    "9d 3b a7 00 21 5b 89 82 51 3a eb 02 0c a5 00 49",
    "7c 84 4d b3 cc d2 1b 81 5d 48 76 d5 71 61 21 a9",
    "86 96 83 38 cf 9d 5b 6d dc 15 ba 3e 7d 95 3b 2f",
  ].join(" ").split(" "),
  (h) => Number.parseInt(h, 16),
);
const CMD = { Idle: 0x0, Mem: 0x1, CalcCRC: 0x3, Transceive: 0xc, MFAuthent: 0xe, SoftReset: 0xf } as const;
const IRQ = { Tx: 0x40, Rx: 0x20, Idle: 0x10, Err: 0x02, Timer: 0x01 } as const;
/** One bit at 106 kbit/s (128 carrier cycles of 13.56 MHz), in µs. */
const BIT_US = 128 / 13.56;

export interface Rc522Options {
  /** The emulator's clock (µs): answers and timeouts happen in its time. Without one, at once. */
  readonly clock?: Clock;
  readonly cards?: VirtualCard[];
}

export class Rc522 implements SpiBusDevice {
  readonly cards: VirtualCard[];
  private readonly clock: Clock | null;
  private readonly regs = new Uint8Array(64);
  private fifo: number[] = [];
  private session: CardSession | null = null;
  private mfuMem = new Array<number>(25).fill(0);
  /** An answer or a timeout on its way, in the clock's time. */
  private event: { at: number; apply: () => void } | null = null;
  private addr: { read: boolean; reg: number } | null = null;
  /** The card on the reader: an index into `cards`, or −1. */
  card = -1;

  constructor(options: Rc522Options = {}) {
    this.clock = options.clock ?? null;
    this.cards = options.cards ?? virtualCards();
    this.softReset();
  }

  /** The page's tray: `card` is the card on the reader (−1: none). */
  input(values: Readonly<Record<string, number>>): void {
    const next = Math.trunc(values.card ?? -1);
    if (next === this.card) return;
    this.card = next >= 0 && next < this.cards.length ? next : -1;
    const card = this.cards[this.card];
    this.session = card ? new CardSession(card) : null;
  }

  select(): void {
    this.addr = null;
  }

  deselect(): void {
    this.addr = null;
  }

  exchange(out: readonly number[]): number[] {
    return out.map((b) => this.byte(b));
  }

  /**
   * The IRQ pin (section 9.3.1.3/4): the enabled request bits of ComIrqReg and DivIrqReg, inverted
   * with IRqInv (ComIEnReg bit 7, set at reset: active low). Answers and timeouts due by now land
   * first, so the line falls at the emulator's next frame after them.
   */
  irq(): number {
    this.settle();
    const com = (this.regs[R.ComIrq] ?? 0) & (this.regs[R.ComIEn] ?? 0) & 0x7f;
    const div = (this.regs[R.DivIrq] ?? 0) & (this.regs[R.DivIEn] ?? 0) & 0x14;
    const active = com !== 0 || div !== 0;
    const inverted = ((this.regs[R.ComIEn] ?? 0) & 0x80) !== 0;
    return active !== inverted ? 1 : 0;
  }

  /** A register as the SPI reads it (for the tests). */
  peek(reg: number): number {
    this.settle();
    return this.regs[reg] ?? 0;
  }

  private now(): number {
    return this.clock?.now() ?? 0;
  }

  private settle(): void {
    if (this.event && (this.clock === null || this.now() >= this.event.at)) {
      const e = this.event;
      this.event = null;
      e.apply();
    }
  }

  private byte(b: number): number {
    if (this.addr === null) {
      this.addr = { read: (b & 0x80) !== 0, reg: (b >> 1) & 0x3f };
      return 0x00;
    }
    if (this.addr.read) {
      const value = this.read(this.addr.reg);
      // The byte clocked out now is the next address (or 00h to end).
      this.addr = { read: (b & 0x80) !== 0, reg: (b >> 1) & 0x3f };
      return value;
    }
    this.write(this.addr.reg, b);
    return 0x00;
  }

  private read(reg: number): number {
    this.settle();
    switch (reg) {
      case R.FIFOData:
        return this.fifo.shift() ?? 0;
      case R.FIFOLevel:
        return Math.min(this.fifo.length, 64);
      case R.Status1:
        // CRCReady (bit 5) after CalcCRC; CRCOk (bit 6) and LoAlert (bit 0) otherwise.
        return ((this.regs[R.DivIrq] ?? 0) & 0x04 ? 0x20 : 0) | 0x41;
      default:
        return this.regs[reg] ?? 0;
    }
  }

  private write(reg: number, v: number): void {
    this.settle();
    switch (reg) {
      case R.FIFOData:
        if (this.fifo.length < 64) this.fifo.push(v);
        else this.regs[R.Error] = (this.regs[R.Error] ?? 0) | 0x10; // BufferOvfl
        return;
      case R.FIFOLevel:
        if (v & 0x80) {
          this.fifo = [];
          this.regs[R.Error] = (this.regs[R.Error] ?? 0) & ~0x10;
        }
        return;
      case R.ComIrq:
      case R.DivIrq: {
        const mask = v & 0x7f;
        const now = this.regs[reg] ?? 0;
        this.regs[reg] = v & 0x80 ? now | mask : now & ~mask;
        return;
      }
      case R.Status2:
        // Only MFCrypto1On (bit 3) can be cleared by the host.
        this.regs[R.Status2] = (this.regs[R.Status2] ?? 0) & (v | ~0x08);
        return;
      case R.BitFraming:
        this.regs[R.BitFraming] = v & 0x7f;
        if (v & 0x80 && ((this.regs[R.Command] ?? 0) & 0x0f) === CMD.Transceive) this.transmit();
        return;
      case R.TxControl:
        this.regs[R.TxControl] = v;
        // The field off resets the card in it (it loses power).
        if ((v & 0x03) === 0) this.session?.reset();
        return;
      case R.Command:
        this.command(v);
        return;
      case R.Version:
        return;
      default:
        this.regs[reg] = v;
    }
  }

  private softReset(): void {
    this.regs.fill(0);
    for (const [k, v] of Object.entries(RESET)) this.regs[Number(k)] = v;
    this.fifo = [];
    this.event = null;
    this.session?.reset();
  }

  private command(v: number): void {
    const cmd = v & 0x0f;
    this.regs[R.Command] = v & 0x3f;
    this.event = null;
    switch (cmd) {
      case CMD.SoftReset:
        this.softReset();
        return;
      case CMD.Idle:
        return;
      case CMD.Mem:
        // 25 bytes between the FIFO and the internal buffer (section 10.3.1.2).
        if (this.fifo.length >= 25) this.mfuMem = this.fifo.splice(0, 25);
        else this.fifo = [...this.mfuMem];
        this.idle();
        return;
      case CMD.CalcCRC: {
        if (((this.regs[0x36] ?? 0) & 0x0f) === 0x09) {
          // The known bytes come from 25 zero bytes in the internal buffer; with others the result is wrong
          // (which bytes, the sheet does not say: these only differ).
          this.fifo = this.mfuMem.every((b) => b === 0) ? [...SELF_TEST] : SELF_TEST.map((b, i) => b ^ (this.mfuMem[i % 25] ?? 0));
          this.regs[R.DivIrq] = (this.regs[R.DivIrq] ?? 0) | 0x04;
          return;
        }
        const preset = [0x0000, 0x6363, 0xa671, 0xffff][(this.regs[R.Mode] ?? 0) & 0x03] ?? 0x6363;
        const crc = crcA(this.fifo, preset);
        this.fifo = [];
        this.regs[R.CRCResultL] = crc & 0xff;
        this.regs[R.CRCResultH] = crc >> 8;
        this.regs[R.DivIrq] = (this.regs[R.DivIrq] ?? 0) | 0x04;
        return; // CalcCRC stays active until Idle
      }
      case CMD.MFAuthent: {
        const f = this.fifo.splice(0, 12);
        const t = this.now() + 2 * 9 * 12 * BIT_US;
        const ok = f.length === 12 && this.antennaOn() && this.session !== null && this.session.authenticate(f[0] ?? 0, f[1] ?? 0, f.slice(2, 8), f.slice(8, 12));
        if (ok) {
          this.later(t, () => {
            this.regs[R.Status2] = (this.regs[R.Status2] ?? 0) | 0x08;
            this.idle();
          });
        } else this.timeout(t);
        return;
      }
      default:
        return; // Transceive: waits for StartSend
    }
  }

  private antennaOn(): boolean {
    return ((this.regs[R.TxControl] ?? 0) & 0x03) !== 0;
  }

  private idle(): void {
    this.regs[R.Command] = (this.regs[R.Command] ?? 0) & 0xf0;
    this.regs[R.ComIrq] = (this.regs[R.ComIrq] ?? 0) | IRQ.Idle;
  }

  private later(at: number, apply: () => void): void {
    if (this.clock === null) apply();
    else this.event = { at, apply };
  }

  /** TimerIRq after TReload ticks of the prescaled clock, counted from the end of the frame. */
  private timeout(from: number): void {
    const prescaler = (((this.regs[R.TMode] ?? 0) & 0x0f) << 8) | (this.regs[R.TPrescaler] ?? 0);
    const reload = (((this.regs[R.TReloadH] ?? 0) << 8) | (this.regs[R.TReloadL] ?? 0)) + 1;
    const us = (reload * (2 * prescaler + 1)) / 13.56;
    this.later(from + us, () => {
      this.regs[R.ComIrq] = (this.regs[R.ComIrq] ?? 0) | IRQ.Timer;
    });
  }

  private transmit(): void {
    const frame = this.fifo.splice(0, this.fifo.length);
    const txLastBits = (this.regs[R.BitFraming] ?? 0) & 0x07;
    const bits = frame.length * 9 - (txLastBits ? 8 - txLastBits : 0);
    const sent = this.now() + bits * BIT_US;
    this.regs[R.Error] = 0;
    this.regs[R.ComIrq] = (this.regs[R.ComIrq] ?? 0) | IRQ.Tx;
    const answer = this.antennaOn() && this.session ? this.session.frame(frame, txLastBits) : null;
    if (!answer) {
      this.timeout(sent);
      return;
    }
    // The card answers 86 µs (1172 carrier cycles, ISO 14443-3 FDT) after the frame.
    const at = sent + 86 + answer.bytes.length * 9 * BIT_US;
    this.later(at, () => {
      this.fifo = [...answer.bytes];
      this.regs[R.Control] = ((this.regs[R.Control] ?? 0) & 0xf8) | (answer.lastBits & 0x07);
      this.regs[R.ComIrq] = (this.regs[R.ComIrq] ?? 0) | IRQ.Rx;
    });
  }
}
