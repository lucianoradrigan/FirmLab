import { describe, expect, it } from "vitest";
import { DeviceHost, FrameClock } from "../devices/host.ts";
import { DEV_OP, type DevRequest } from "../devices/frames.ts";
import { emulatedBoard } from "../devices/boards.ts";
import { Mcp3008 } from "../sensors/spi.ts";
import { framed } from "./bus-device.ts";
import { blankCard, crcA, Rc522, valueBlock } from "./rc522.ts";
import { St7789 } from "./st7789.ts";

// Etapa 27.4: the SPI parts of the emulated ESP32-S3, driven as their firmware drives them.

/** Adafruit_ST7789 in rotation 1 (MADCTL MY|MV, the window's rows from 35), then RAMWR. */
function drawRect(tft: St7789, x: number, y: number, w: number, h: number, color: number, madctl = 0xa0, rowStart = 35) {
  const cmd = (c: number, ...data: number[]) => {
    tft.exchange([c], { dc: 0 });
    if (data.length) tft.exchange(data, { dc: 1 });
  };
  cmd(0x36, madctl);
  const x1 = x + w - 1;
  const y0 = y + rowStart;
  const y1 = y0 + h - 1;
  cmd(0x2a, x >> 8, x & 0xff, x1 >> 8, x1 & 0xff);
  cmd(0x2b, y0 >> 8, y0 & 0xff, y1 >> 8, y1 & 0xff);
  cmd(0x2c);
  const px: number[] = [];
  for (let i = 0; i < w * h; i++) px.push(color >> 8, color & 0xff);
  tft.exchange(px, { dc: 1 });
}

describe("ST7789 (Etapa 27.4)", () => {
  it("shows what rotation 1 draws upright, in a 320 × 170 view", () => {
    const tft = new St7789();
    tft.exchange([0x11], { dc: 0 });
    tft.exchange([0x29], { dc: 0 });
    drawRect(tft, 10, 20, 3, 2, 0xf800);
    expect([tft.viewWidth, tft.viewHeight]).toEqual([320, 170]);
    expect(tft.pixel(10, 20)).toBe(0xf800);
    expect(tft.pixel(12, 21)).toBe(0xf800);
    expect(tft.pixel(13, 21)).toBe(0);
    expect(tft.pixel(10, 22)).toBe(0);
    const { frame, state } = tft.take();
    expect(state).toEqual({ on: true, sleeping: false, inverted: false });
    expect(frame && [frame.x, frame.y, frame.w, frame.h]).toEqual([10, 20, 3, 2]);
    expect(tft.take().frame).toBeNull();
  });

  // ST7789V datasheet v1.3, section 8.12, figure 33 (p. 125): where the host's (0,0) lands in the memory
  // (seen from the hardware's (0,0), top left) and which way its first line runs, for each MV MX MY.
  it.each([
    ["0 0 0", 0x00, [0, 0], [1, 0], [0, 1]],
    ["0 0 1", 0x80, [0, 319], [1, 0], [0, -1]],
    ["0 1 0", 0x40, [239, 0], [-1, 0], [0, 1]],
    ["0 1 1 (setRotation 0)", 0xc0, [239, 319], [-1, 0], [0, -1]],
    ["1 0 0", 0x20, [0, 0], [0, 1], [1, 0]],
    ["1 0 1 (setRotation 1)", 0xa0, [0, 319], [0, -1], [1, 0]],
    ["1 1 0 (setRotation 3)", 0x60, [239, 0], [0, 1], [-1, 0]],
    ["1 1 1", 0xe0, [239, 319], [0, -1], [-1, 0]],
  ])("puts the memory where the datasheet does with MV MX MY = %s (C3.7)", (_, madctl, [c0, r0], [cx, rx], [cy, ry]) => {
    const tft = new St7789({ width: 240, height: 320, colOffset: 0, rowOffset: 0 });
    const memory = (col: number, row: number) => tft.pixel(319 - row, col);
    for (const [x, y, colour] of [[0, 0, 1], [7, 0, 2], [0, 5, 3], [100, 200, 4]] as const) {
      drawRect(tft, x, y, 1, 1, colour, madctl, 0);
      expect(memory(c0! + x * cx! + y * cy!, r0! + x * rx! + y * ry!)).toBe(colour);
    }
  });

  it.each([0, 1, 2, 3])("fits a full 1.9-inch screen in the panel with Adafruit's rotation %i, never mirrored (C3.7)", (rotation) => {
    const tft = new St7789();
    const madctl = [0xc0, 0xa0, 0x00, 0x60][rotation]!;
    const portrait = rotation % 2 === 0;
    const [w, h] = portrait ? [170, 320] : [320, 170];
    const at = (x: number, y: number, colour: number) =>
      portrait ? drawRect(tft, x + 35, y, 1, 1, colour, madctl, 0) : drawRect(tft, x, y, 1, 1, colour, madctl);
    at(0, 0, 1); // the text's top left
    at(w - 1, 0, 2); // its top right
    at(0, h - 1, 3); // its bottom left
    const corners = [tft.pixel(0, 0), tft.pixel(319, 0), tft.pixel(319, 169), tft.pixel(0, 169)]; // clockwise
    // The panel does not move, so each rotation is the same picture a quarter turn on: 1 is the upright one.
    expect(corners).toEqual([[2, 0, 3, 1], [1, 2, 0, 3], [3, 1, 2, 0], [0, 3, 1, 2]][rotation]);
  });

  it("swaps red and blue on the panel with MADCTL's BGR bit, what was drawn before too (C3.7)", () => {
    const tft = new St7789();
    drawRect(tft, 0, 0, 1, 1, 0xf800);
    drawRect(tft, 1, 0, 1, 1, 0x07e0);
    tft.take();
    tft.exchange([0x36], { dc: 0 });
    tft.exchange([0xa8], { dc: 1 });
    expect([tft.pixel(0, 0), tft.pixel(1, 0)]).toEqual([0x001f, 0x07e0]);
    expect(tft.take().frame).toMatchObject({ w: 320, h: 170 });
    tft.exchange([0x36], { dc: 0 });
    tft.exchange([0xa8], { dc: 1 });
    expect(tft.take().frame).toBeNull(); // the same order again: nothing to redraw
    tft.exchange([0x01], { dc: 0 }); // SWRESET: back to RGB
    expect(tft.pixel(0, 0)).toBe(0xf800);
  });

  it("inverts colours with INVON, as the module needs", () => {
    const tft = new St7789();
    drawRect(tft, 0, 0, 1, 1, 0x0000);
    tft.exchange([0x21], { dc: 0 });
    expect(tft.pixel(0, 0)).toBe(0xffff);
  });

  it("draws outside the visible 170 columns into memory only", () => {
    const tft = new St7789();
    drawRect(tft, 0, 0, 1, 1, 0x1234, 0xa0, 0); // memory column 0, left of the panel
    expect(tft.take().frame).toBeNull();
  });
});

describe("MCP3008 on the SPI bus (Etapa 27.4)", () => {
  it("answers byte by byte while selected, from the page's eight sliders", () => {
    const adc = new Mcp3008(3.3);
    const dev = framed(adc);
    dev.input?.({ ch0: 3.3, ch5: 1.65, ch7: 99 });
    dev.select();
    // Arduino's SPI.transfer: one byte per transaction, the chip select held low.
    const reply = [0x01, 0xd0, 0x00].map((b) => dev.exchange([b], { dc: null })[0]);
    dev.deselect();
    expect(((reply[1]! & 0x03) << 8) | reply[2]!).toBe(512); // channel 5 at VREF/2
    expect(adc.code(0)).toBe(1023);
    expect(adc.code(7)).toBe(1023); // clamped to VREF
  });
});

/** The kit's register access (rfid-kit/src/mfrc522.h: 8.1.2, address byte (reg << 1) | read). */
function rc522Bus(rc: Rc522) {
  const write = (reg: number, ...values: number[]) => {
    rc.select();
    rc.exchange([(reg << 1) & 0x7e, ...values]);
    rc.deselect();
  };
  const read = (reg: number, n = 1): number[] => {
    rc.select();
    const a = 0x80 | (reg << 1);
    const out = rc.exchange([...new Array<number>(n).fill(a), 0]).slice(1);
    rc.deselect();
    return out;
  };
  /** The kit's communicate(): FIFO in, StartSend, wait for Rx/Idle or the timer, FIFO out. */
  const transceive = (frame: number[], txLastBits = 0): { status: "ok" | "timeout"; bytes: number[]; lastBits: number } => {
    write(0x01, 0x00);
    write(0x04, 0x7f);
    write(0x0a, 0x80);
    write(0x09, ...frame);
    write(0x0d, txLastBits);
    write(0x01, 0x0c);
    write(0x0d, 0x80 | txLastBits);
    const irq = read(0x04)[0]!;
    if (irq & 0x30) {
      const n = read(0x0a)[0]!;
      return { status: "ok", bytes: read(0x09, n), lastBits: read(0x0c)[0]! & 7 };
    }
    return { status: irq & 0x01 ? "timeout" : "ok", bytes: [], lastBits: 0 };
  };
  return { write, read, transceive };
}

const withCrc = (b: number[]) => {
  const c = crcA(b);
  return [...b, c & 0xff, c >> 8];
};

describe("RC522 with virtual cards (Etapa 27.4)", () => {
  it("reads its version and computes CRC_A as the chip does", () => {
    const rc = new Rc522();
    const bus = rc522Bus(rc);
    expect(bus.read(0x37)).toEqual([0x92]);
    // ISO/IEC 14443-3, annex B: CRC_A of 00h 00h is 1EA0h (sent A0h first).
    expect(crcA([0x00, 0x00])).toBe(0x1ea0);
    bus.write(0x11, 0x3d);
    bus.write(0x09, 0x00, 0x00);
    bus.write(0x01, 0x03);
    expect(bus.read(0x05)[0]! & 0x04).toBe(0x04);
    expect([bus.read(0x22)[0], bus.read(0x21)[0]]).toEqual([0xa0, 0x1e]);
  });

  // C4.3: sections 9.2.4.7 and 18.3.1.4 of the sheet (rev. 3.2): AutoTestReg 1001b, then CalcCRC, and 64 bytes in the FIFO.
  it("runs its digital self test only when AutoTestReg asks for it, from 25 zero bytes", () => {
    const test = (fill: number, enable: number) => {
      const bus = rc522Bus(new Rc522());
      bus.write(0x0a, 0x80);
      bus.write(0x09, ...new Array<number>(25).fill(fill));
      bus.write(0x01, 0x01);
      bus.write(0x36, enable);
      bus.write(0x09, 0x00);
      bus.write(0x01, 0x03);
      const level = bus.read(0x0a)[0]! & 0x7f;
      bus.write(0x01, 0x00);
      return { level, bytes: Array.from({ length: level }, () => bus.read(0x09)[0]!) };
    };
    const good = test(0, 0x09);
    expect(good.level).toBe(64);
    expect(good.bytes.slice(0, 4)).toEqual([0x00, 0xeb, 0x66, 0xba]);
    expect(test(0, 0x09).bytes).toEqual(good.bytes); // the same every time, as a clone's check asks
    expect(test(1, 0x09).bytes).not.toEqual(good.bytes);
    expect(test(0, 0x00).level).toBe(0); // a plain CalcCRC
  });

  it("wakes, selects, authenticates and reads a card the page put on the reader", () => {
    const rc = new Rc522();
    const bus = rc522Bus(rc);
    bus.write(0x14, 0x83); // antenna on
    expect(bus.transceive([0x26], 7).status).toBe("timeout"); // no card on the reader
    rc.input({ card: 0 });
    const atqa = bus.transceive([0x26], 7);
    expect(atqa.bytes).toEqual([0x04, 0x00]);
    const uid = bus.transceive([0x93, 0x20]).bytes;
    expect(uid).toEqual([0xf0, 0x1a, 0x27, 0x01, 0xf0 ^ 0x1a ^ 0x27 ^ 0x01]);
    const sak = bus.transceive(withCrc([0x93, 0x70, ...uid])).bytes;
    expect(sak.slice(0, 1)).toEqual([0x08]);
    // MFAuthent with key A FFFFFFFFFFFFh for block 4.
    bus.write(0x09, 0x60, 0x04, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...uid.slice(0, 4));
    bus.write(0x01, 0x0e);
    expect(bus.read(0x08)[0]! & 0x08).toBe(0x08); // MFCrypto1On
    const block = bus.transceive(withCrc([0x30, 0x04])).bytes;
    expect(String.fromCharCode(...block.slice(0, 7))).toBe("FirmLab");
    expect(crcA(block.slice(0, 16))).toBe(block[16]! | (block[17]! << 8));
    // Another sector without its key: NAK (4 bits).
    expect(bus.transceive(withCrc([0x30, 0x08]))).toMatchObject({ bytes: [0x04], lastBits: 4 });
  });

  it("refuses a wrong key: the timer runs out and Crypto1 stays off", () => {
    const rc = new Rc522();
    const bus = rc522Bus(rc);
    bus.write(0x14, 0x83);
    rc.input({ card: 1 });
    bus.transceive([0x52], 7);
    const uid = bus.transceive([0x93, 0x20]).bytes;
    bus.transceive(withCrc([0x93, 0x70, ...uid]));
    bus.write(0x09, 0x60, 0x04, 0, 1, 2, 3, 4, 5, ...uid.slice(0, 4));
    bus.write(0x01, 0x0e);
    expect(bus.read(0x04)[0]! & 0x01).toBe(0x01);
    expect(bus.read(0x08)[0]! & 0x08).toBe(0);
  });

  it("leaves the selected state on an unexpected frame, so the next WUPA finds it (ISO/IEC 14443-3, 6.2)", () => {
    const rc = new Rc522();
    const bus = rc522Bus(rc);
    bus.write(0x14, 0x83);
    rc.input({ card: 0 });
    bus.transceive([0x52], 7);
    const uid = bus.transceive([0x93, 0x20]).bytes;
    bus.transceive(withCrc([0x93, 0x70, ...uid]));
    // No HLTA after the exchange: the first WUPA is an error for the selected card, the next wakes it.
    expect(bus.transceive([0x52], 7).status).toBe("timeout");
    expect(bus.transceive([0x52], 7).bytes).toEqual([0x04, 0x00]);
    // REQA does not wake a halted card; WUPA does.
    bus.transceive([0x93, 0x20]);
    bus.transceive(withCrc([0x93, 0x70, ...uid]));
    bus.transceive(withCrc([0x50, 0x00]));
    expect(bus.transceive([0x26], 7).status).toBe("timeout");
    expect(bus.transceive([0x52], 7).bytes).toEqual([0x04, 0x00]);
  });

  it("writes a block and counts with the value operations", () => {
    const card = blankCard("t", [0xf0, 1, 2, 3]);
    card.blocks[5] = valueBlock(10, 5);
    const rc = new Rc522({ cards: [card] });
    const bus = rc522Bus(rc);
    bus.write(0x14, 0x83);
    rc.input({ card: 0 });
    bus.transceive([0x26], 7);
    const uid = bus.transceive([0x93, 0x20]).bytes;
    bus.transceive(withCrc([0x93, 0x70, ...uid]));
    bus.write(0x09, 0x60, 0x05, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...uid.slice(0, 4));
    bus.write(0x01, 0x0e);
    expect(bus.transceive(withCrc([0xa0, 0x04]))).toMatchObject({ bytes: [0x0a], lastBits: 4 });
    expect(bus.transceive(withCrc(Array.from({ length: 16 }, (_, i) => i)))).toMatchObject({ bytes: [0x0a] });
    expect(card.blocks[4]).toEqual(Array.from({ length: 16 }, (_, i) => i));
    expect(bus.transceive(withCrc([0xc1, 0x05])).bytes).toEqual([0x0a]);
    expect(bus.transceive(withCrc([3, 0, 0, 0])).status).toBe("timeout"); // the value step has no answer
    expect(bus.transceive(withCrc([0xb0, 0x05])).bytes).toEqual([0x0a]);
    expect(card.blocks[5]).toEqual(valueBlock(13, 5));
    // Block 0 is read-only.
    bus.write(0x09, 0x60, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...uid.slice(0, 4));
    bus.write(0x01, 0x0e);
    bus.transceive(withCrc([0xa0, 0x00]));
    expect(bus.transceive(withCrc(new Array<number>(16).fill(0))).bytes).toEqual([0x04]);
  });

  it("answers in the emulator's time: the card's bytes after their bits at 106 kbit/s", () => {
    const clock = new FrameClock();
    const rc = new Rc522({ clock });
    const bus = rc522Bus(rc);
    bus.write(0x14, 0x83);
    rc.input({ card: 2 });
    bus.write(0x09, 0x26);
    bus.write(0x01, 0x0c);
    bus.write(0x0d, 0x87);
    expect(bus.read(0x04)[0]! & 0x20).toBe(0); // not yet
    clock.set(400);
    expect(bus.read(0x04)[0]! & 0x20).toBe(0x20);
    expect(bus.read(0x0a)).toEqual([2]);
  });
});

describe("SPI parts on the emulated DevKitC-1 (Etapa 27.4)", () => {
  const req = (op: number, atUs: number, payload: number[], bus = 2): DevRequest => ({ op, bus, atUs, payload: Uint8Array.from(payload) });
  /** The GPIO frame: output levels and enables, one bit per pin. */
  const gpio = (low: number[], enabled: number[]) => {
    let out = (1n << 49n) - 1n;
    let en = 0n;
    for (const p of low) out &= ~(1n << BigInt(p));
    for (const p of enabled) en |= 1n << BigInt(p);
    const bytes: number[] = [];
    for (let i = 0; i < 8; i++) bytes.push(Number((out >> BigInt(8 * i)) & 0xffn));
    for (let i = 0; i < 8; i++) bytes.push(Number((en >> BigInt(8 * i)) & 0xffn));
    return bytes;
  };

  it("selects a part by its chip-select GPIO and gives the display its D/C line", () => {
    const host = new DeviceHost((clock) => emulatedBoard("esp32-s3-devkitc1", clock));
    const log: { id: string | null; count: number }[] = [];
    host.onSpi((t) => log.push({ id: t.id, count: t.count }));
    const tft = host.spiParts().find((p) => p.id === "st7789")!.device as St7789;
    // CS (10) low, D/C (9) low: a command.
    host.handle(req(DEV_OP.gpio, 1, gpio([10, 9], [10, 9])));
    host.handle(req(DEV_OP.spiXfer, 2, [0x29]));
    host.handle(req(DEV_OP.gpio, 3, gpio([], [10, 9])));
    expect(tft.on).toBe(true);
    expect(log).toEqual([{ id: "st7789", count: 1 }]);
  });

  it("tells the emulator when only the write-only display is selected, and takes its posted bytes", () => {
    const host = new DeviceHost((clock) => emulatedBoard("esp32-s3-devkitc1", clock));
    const tft = host.spiParts().find((p) => p.id === "st7789")!.device as St7789;
    // The display alone on SPI2: bit 2 of the mask. Its transfers come as spiPost, with no reply.
    expect(Array.from(host.handle(req(DEV_OP.gpio, 1, gpio([10, 9], [10, 9]))).payload ?? [])).toEqual([1 << 2]);
    expect(host.handle(req(DEV_OP.spiPost, 2, [0x29]))).toEqual({ status: 0 });
    expect(tft.on).toBe(true);
    // The RC522 answers on MISO: selecting it clears its host's bit.
    expect(Array.from(host.handle(req(DEV_OP.gpio, 3, gpio([15], [10, 9, 15]))).payload ?? [])).toEqual([0]);
  });

  it("reaches the RC522 on SPI3 with its SS on GPIO15, and nothing answers on a free pin", () => {
    const host = new DeviceHost((clock) => emulatedBoard("esp32-s3-devkitc1", clock));
    host.handle(req(DEV_OP.gpio, 1, gpio([15], [15]), 0));
    const version = Array.from(host.handle(req(DEV_OP.spiXfer, 2, [0x80 | (0x37 << 1), 0x00], 3)).payload ?? []);
    expect(version).toEqual([0x00, 0x92]);
    host.handle(req(DEV_OP.gpio, 3, gpio([4], [4, 15]), 0));
    expect(Array.from(host.handle(req(DEV_OP.spiXfer, 4, [0x80 | (0x37 << 1), 0x00], 3)).payload ?? [])).toEqual([0xff, 0xff]);
  });

  it("takes the page's controls by part id", () => {
    const host = new DeviceHost((clock) => emulatedBoard("esp32-s3-devkitc1", clock));
    expect(host.deviceInput("rc522", { card: 1 })).toBe(true);
    expect((host.spiDevice("rc522") as Rc522).card).toBe(1);
    expect(host.deviceInput("nothing", {})).toBe(false);
  });
});

describe("the RC522's IRQ line (Etapa 27.4)", () => {
  it("falls when an enabled request is raised, and the reply carries it to the emulator", () => {
    const host = new DeviceHost((clock) => emulatedBoard("esp32-s3-devkitc1", clock));
    const rc = host.spiDevice("rc522") as Rc522;
    const bus = rc522Bus(rc);
    // Reset: IRqInv set, nothing enabled: the line rests high, and the first reply says so.
    expect(host.handle({ op: DEV_OP.time, bus: 0, atUs: 1, payload: new Uint8Array() }).pins).toEqual([[13, 1]]);
    bus.write(0x02, 0x80 | 0x20); // RxIEn
    bus.write(0x14, 0x83);
    rc.input({ card: 0 });
    bus.write(0x09, 0x26);
    bus.write(0x01, 0x0c);
    bus.write(0x0d, 0x87);
    expect(host.handle({ op: DEV_OP.time, bus: 0, atUs: 2, payload: new Uint8Array() }).pins).toBeUndefined();
    expect(host.handle({ op: DEV_OP.time, bus: 0, atUs: 1000, payload: new Uint8Array() }).pins).toEqual([[13, 0]]);
  });
});
