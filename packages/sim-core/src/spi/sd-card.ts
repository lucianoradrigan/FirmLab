// C3.5: a microSD card (SDHC, 3.7 GB) in SPI mode, for the lab that logs to one (SEN-06). Source: SD
// Association, "Physical Layer Simplified Specification", chapter 7 "SPI Mode": the 6-byte command frame
// and its CRC7, R1, R2, R3 and R7, the data tokens (FEh, FCh, FDh), CRC16-CCITT, the data response
// (xxx0sss1b) and busy; section 5.3.3 (CSD version 2.0), 5.2 (CID) and 5.6 (SCR). Cited, not copied.
//
// Modelled: CMD0, 8, 9, 10, 12, 13, 16, 17, 18, 24, 25, 32, 33, 38, 55, 58, 59 and ACMD13, 22, 23, 41, 42, 51; the CRC
// checked once CMD59 asks for it (CMD0's and CMD8's always). Not modelled: how long a real card takes (it
// answers after one byte and is busy for two), wear, a card taken out halfway, the SD and SDIO bus modes.
import type { SpiBusDevice } from "./bus-device.ts";
import { type CardFile, formatFat32, readFat32, type Sectors } from "./fat32.ts";

const C_SIZE = 7579;
export const CARD_SECTORS = (C_SIZE + 1) * 1024;

export function crc7(bytes: readonly number[]): number {
  let crc = 0;
  for (const b of bytes)
    for (let i = 7; i >= 0; i--) {
      const bit = ((b >> i) & 1) ^ ((crc >> 6) & 1);
      crc = ((crc << 1) & 0x7f) ^ (bit ? 0x09 : 0);
    }
  return crc;
}
export function crc16(bytes: ArrayLike<number>): number {
  let crc = 0;
  for (let k = 0; k < bytes.length; k++) {
    crc ^= (bytes[k] ?? 0) << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc;
}
const signed = (b: number[]): number[] => [...b, (crc7(b) << 1) | 1];

const IDLE = 0x01;
const ILLEGAL = 0x04;
const BAD_CRC = 0x08;
const ADDRESS = 0x20;
const [START, START_MANY, STOP_MANY] = [0xfe, 0xfc, 0xfd];

export class SdCard implements SpiBusDevice {
  private readonly blocks = new Map<number, Uint8Array>();
  private readonly disk: Sectors = {
    count: CARD_SECTORS,
    read: (lba) => this.blocks.get(lba) ?? new Uint8Array(512),
    write: (lba, bytes) => void this.blocks.set(lba, bytes.slice()),
  };
  private command: number[] = [];
  private reply: number[] = [];
  private idle = true;
  private app = false;
  private checked = false;
  /** Block a read goes on from until CMD12, block a write goes to, the data block being received. */
  private reading: number | null = null;
  private writing: { lba: number; many: boolean } | null = null;
  private data: number[] | null = null;
  private erase: [number, number] = [0, 0];
  writes = 0;
  reads = 0;

  /** `kept`: the card as it was left (`contents`); without it, a new one, formatted. */
  constructor(kept?: Uint8Array) {
    if (kept) for (let i = 0; i + 516 <= kept.length; i += 516) this.blocks.set(new DataView(kept.buffer, kept.byteOffset + i, 4).getUint32(0, true), kept.slice(i + 4, i + 516));
    else formatFat32(this.disk);
  }

  /** Every block that was ever written: u32 number, 512 bytes. */
  contents(): Uint8Array {
    const out = new Uint8Array(this.blocks.size * 516);
    let at = 0;
    for (const [lba, bytes] of this.blocks) {
      new DataView(out.buffer, at, 4).setUint32(0, lba, true);
      out.set(bytes, at + 4);
      at += 516;
    }
    return out;
  }

  files(limit?: number): CardFile[] | null {
    return readFat32(this.disk, limit);
  }

  private told = -1;
  /**
   * What the page shows, when a block was written since the last call: the files, as JSON (the protocol's
   * device state has no lists of objects), each with its size and its first KB in base64: a file can hold any byte.
   */
  poll(): { files: string; writes: number; reads: number } | null {
    if (this.told === this.writes) return null;
    this.told = this.writes;
    const files = (this.files(16_384) ?? []).slice(0, 8).map((f) => ({ name: f.name, size: f.size, base64: base64(f.bytes) }));
    return { files: JSON.stringify(files), writes: this.writes, reads: this.reads };
  }

  select(): void {
    this.command = [];
  }
  deselect(): void {
    this.command = [];
    this.reply = [];
  }

  exchange(out: readonly number[]): number[] {
    return out.map((byte) => {
      if (this.reply.length === 0 && this.reading !== null) this.next();
      const back = this.reply.shift() ?? 0xff;
      this.take(byte);
      return back;
    });
  }

  private next(): void {
    const lba = this.reading ?? 0;
    this.reading = lba + 1 < CARD_SECTORS ? lba + 1 : null;
    this.block(this.disk.read(lba));
    this.reads++;
  }
  private block(bytes: ArrayLike<number>): void {
    const crc = crc16(bytes);
    this.reply.push(0xff, START, ...Array.from(bytes), crc >> 8, crc & 0xff);
  }

  private take(byte: number): void {
    if (this.data) {
      this.data.push(byte);
      if (this.data.length === 514) this.store(this.data);
      return;
    }
    if (this.command.length === 0 && this.writing) {
      if (byte === (this.writing.many ? START_MANY : START)) {
        this.data = [];
        return;
      }
      if (this.writing.many && byte === STOP_MANY) {
        this.writing = null;
        this.reply = [0xff, 0x00, 0x00];
        return;
      }
    }
    if (this.command.length === 0 && (byte & 0xc0) !== 0x40) return;
    this.command.push(byte);
    if (this.command.length === 6) {
      const c = this.command;
      this.command = [];
      this.run(c);
    }
  }

  private store(data: number[]): void {
    this.data = null;
    const { lba, many } = this.writing ?? { lba: 0, many: false };
    if (this.checked && crc16(data.slice(0, 512)) !== (((data[512] ?? 0) << 8) | (data[513] ?? 0))) {
      this.reply = [0x0b];
    } else if (lba >= CARD_SECTORS) {
      this.reply = [0x0d];
    } else {
      this.disk.write(lba, Uint8Array.from(data.slice(0, 512)));
      this.writes++;
      this.reply = [0x05, 0x00, 0x00];
    }
    this.writing = many ? { lba: lba + 1, many } : null;
  }

  private run(c: readonly number[]): void {
    const cmd = (c[0] ?? 0) & 0x3f;
    const arg = (((c[1] ?? 0) << 24) | ((c[2] ?? 0) << 16) | ((c[3] ?? 0) << 8) | (c[4] ?? 0)) >>> 0;
    const app = this.app;
    this.app = false;
    const state = this.idle ? IDLE : 0;
    // one byte of 0xFF before every answer, as many cards do (N_CR is 1 to 8)
    const say = (r1: number, ...rest: number[]) => {
      this.reply = [0xff, r1, ...rest];
    };
    if ((this.checked || cmd === 0 || cmd === 8) && ((crc7(c.slice(0, 5)) << 1) | 1) !== c[5]) return say(state | BAD_CRC);
    if (cmd === 12) {
      this.reading = null;
      // the byte after the frame is a stuff byte; then R1, and busy
      this.reply = [0xff, 0xff, state, 0x00];
      return;
    }
    this.reading = null;
    if (app) {
      switch (cmd) {
        case 41:
          this.idle = false;
          return say(0);
        case 13:
          say(state, 0);
          return this.block(new Uint8Array(64));
        case 51:
          say(state);
          // SCR: version 3.0x, 1 and 4 data lines, CMD23 not supported
          return this.block([0x02, 0x35, 0x80, 0, 0, 0, 0, 0]);
        case 22:
          say(state);
          return this.block([0, 0, 0, 0]);
        case 23:
        case 42:
          return say(state);
      }
    }
    const reach = (from: number, then: () => void) => (this.idle ? say(state | ILLEGAL) : from >= CARD_SECTORS ? say(state | ADDRESS) : then());
    switch (cmd) {
      case 0:
        this.idle = true;
        this.checked = false;
        this.writing = null;
        return say(IDLE);
      case 8:
        return say(state, 0, 0, (arg >> 8) & 0x0f, arg & 0xff);
      case 9:
        say(state);
        return this.block(signed([0x40, 0x0e, 0x00, 0x32, 0x5b, 0x59, 0x00, (C_SIZE >> 16) & 0x3f, (C_SIZE >> 8) & 0xff, C_SIZE & 0xff, 0x7f, 0x80, 0x0a, 0x40, 0x00]));
      case 10:
        say(state);
        // maker 0, "FL", "FLAB1", rev 1.0, serial 1, 2026-12
        return this.block(signed([0, 0x46, 0x4c, 0x46, 0x4c, 0x41, 0x42, 0x31, 0x10, 0, 0, 0, 1, 0x01, 0xac]));
      case 13:
        return say(state, 0);
      case 16:
        return say(arg === 512 ? state : state | 0x40);
      case 17:
        return reach(arg, () => {
          say(state);
          this.block(this.disk.read(arg));
          this.reads++;
        });
      case 18:
        return reach(arg, () => {
          say(state);
          this.reading = arg;
        });
      case 24:
      case 25:
        return reach(arg, () => {
          say(state);
          this.writing = { lba: arg, many: cmd === 25 };
        });
      case 32:
      case 33:
        this.erase[cmd - 32] = arg;
        return say(state);
      case 38:
        for (const lba of [...this.blocks.keys()]) if (lba >= this.erase[0] && lba <= this.erase[1]) this.blocks.delete(lba);
        this.reply = [0xff, state, 0x00];
        return;
      case 55:
        this.app = true;
        return say(state);
      case 58:
        return say(state, this.idle ? 0x00 : 0xc0, 0xff, 0x80, 0x00);
      case 59:
        this.checked = (arg & 1) === 1;
        return say(state);
      default:
        return say(state | ILLEGAL);
    }
  }
}

/** The same in Node and in a browser. */
function base64(bytes: Uint8Array): string {
  let letters = "";
  for (const b of bytes) letters += String.fromCharCode(b);
  return btoa(letters);
}
