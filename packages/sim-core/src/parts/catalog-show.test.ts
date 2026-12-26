import { describe, expect, it } from "vitest";
import { Ili9341 } from "../spi/ili9341.ts";
import { Max7219 } from "../spi/max7219.ts";
import { Rfm95, RX_DONE, snrNeeded } from "../spi/rfm95.ts";
import { GPS_AT, nmea, nmeaDegrees } from "./catalog-show.ts";
import { bootPart } from "./catalog-testkit.ts";

// Línea P, P3, batch 4: the figures of each data sheet, and each part's Uno program against its part.
// The SPI ones also try the Uno's SPI (avr/machine.ts), with Arduino's own SPI library.

const HEART_BIG = "66ffffff7e3c1800";
const HEART_SMALL = "00247e7e3c180000";
const frame = (c: { select(): void; exchange(o: readonly number[], l?: unknown): number[]; deselect(): void }, ...bytes: number[]) => {
  c.select();
  const back = c.exchange(bytes, { dc: null });
  c.deselect();
  return back;
};

describe("the parts that show and talk, by their data sheets", () => {
  it("ILI9341: MADCTL 48h is upright with its colours right; without BGR, red and blue change places", () => {
    const c = new Ili9341();
    const cmd = (code: number, ...data: number[]) => {
      c.exchange([code], { dc: 0 });
      c.exchange(data, { dc: 1 });
    };
    const dot = (madctl: number) => {
      cmd(0x36, madctl);
      cmd(0x2a, 0, 10, 0, 10);
      cmd(0x2b, 0, 20, 0, 20);
      cmd(0x2c, 0xf8, 0x00);
      return c.upright(10, 20);
    };
    expect(dot(0x48)).toBe(0xf800);
    expect(dot(0x40)).toBe(0x001f);
    expect(c.picture()).toHaveLength(120 * 160 * 4);
  });
  it("MAX7219: asleep it is dark, the test lights all, and code B draws its digits (table 5)", () => {
    const c = new Max7219();
    frame(c, 0x0b, 7);
    frame(c, 1, 0x81);
    expect(c.lit()[0]).toBe(0);
    frame(c, 0x0c, 1);
    expect(c.lit()[0]).toBe(0x81);
    frame(c, 0x09, 1);
    frame(c, 1, 8);
    expect(c.lit()[0]).toBe(0x7f);
    frame(c, 0x0f, 1);
    expect(c.lit()).toEqual(new Array(8).fill(255));
  });
  it("RFM95W: 14 991 360 steps are 915 MHz, LoRa only from asleep, and the SNR of each factor", () => {
    expect([snrNeeded(7), snrNeeded(9), snrNeeded(12)]).toEqual([-7.5, -12.5, -20]);
    const c = new Rfm95(() => {});
    const set = (reg: number, v: number) => frame(c, reg | 0x80, v);
    expect(frame(c, 0x42, 0)[1]).toBe(0x11);
    set(0x01, 0x85);
    expect(c.lora).toBe(false);
    for (const [r, v] of [[0x01, 0x00], [0x01, 0x80], [0x06, 0xe4], [0x07, 0xc0], [0x08, 0x00], [0x1e, 0x74]] as const) set(r, v);
    expect([c.lora, c.hz]).toEqual([true, 915e6]);
    expect([c.hear([65], 915e6, 7, 5), c.why]).toEqual([false, "asleep"]);
    set(0x01, 0x85);
    expect([c.hear([65], 868e6, 7, 5), c.why]).toEqual([false, "frequency"]);
    expect([c.hear([65], 915e6, 9, 5), c.why]).toEqual([false, "factor"]);
    expect([c.hear([65], 915e6, 7, -8), c.why]).toEqual([false, "noise"]);
    expect(c.hear([65, 66], 915e6, 7, -7)).toBe(true);
    expect(frame(c, 0x12, 0)[1]! & RX_DONE).toBe(RX_DONE);
    set(0x0d, frame(c, 0x10, 0)[1]!);
    expect(frame(c, 0x00, 0, 0).slice(1)).toEqual([65, 66]);
    expect(frame(c, 0x19, 0)[1]).toBe(256 - 28);
  });
  it("GPS: degrees and minutes stuck together, and a known sentence's check", () => {
    expect(nmeaDegrees(GPS_AT.lat, 2)).toBe("5128.67160");
    expect(nmeaDegrees(GPS_AT.lon, 3)).toBe("00000.08880");
    expect(nmea("GPGLL,5300.97914,N,00259.98174,E,125926,A")).toBe("$GPGLL,5300.97914,N,00259.98174,E,125926,A*28\r\n");
  });
});

describe("the parts that show and talk, in the Uno", () => {
  it("ILI9341: draws its number and its bar, over SPI at 8 MHz", () => {
    const p = bootPart("ili9341");
    let s = p.run(4000);
    expect([s["on"], p.lines()[0]]).toEqual([true, "pantalla: lista"]);
    for (let i = 0; i < 1000 && p.last() !== "12"; i++) s = p.run(10);
    s = p.run(200);
    const at = (x: number, y: number) => String(s["px"]).slice(((y >> 1) * 120 + (x >> 1)) * 4, ((y >> 1) * 120 + (x >> 1)) * 4 + 4);
    expect(at(4, 4)).toBe("0010");
    expect(at(30, 250)).toBe("07ff"); // the bar
    expect(at(200, 250)).toBe("4208");
    expect(at(24 + 28 + 10, 60)).toBe("ffe0"); // the 1's middle column
    expect(at(24 + 10, 60)).toBe("0010"); // and its empty corner
    expect(at(132 + 10, 60)).toBe("ffe0"); // the 2's corner
  });
  it("MAX7219: a heart that beats, in whole frames", () => {
    const p = bootPart("max7219");
    const seen = new Set<string>();
    for (let i = 0; i < 120; i++) seen.add(String(p.run(10)["px"]));
    expect([seen.has(HEART_BIG), seen.has(HEART_SMALL)]).toEqual([true, true]);
    expect(p.state()).toMatchObject({ awake: true, odd: 0, light: 3 });
  });
  it("TM1637: a clock, each byte answered", () => {
    const p = bootPart("tm1637");
    expect(p.run(3100)).toMatchObject({ text: "00:03", light: 2 });
    p.run(500);
    expect(p.state()["text"]).toBe("00 03");
    expect(p.text()).not.toContain("error");
    expect(Number(p.state()["acks"]) % 7).toBe(0);
  });
  it("74HC595: one LED that goes by, then a count, shown whole", () => {
    const p = bootPart("74hc595");
    expect(p.run(60)["leds"]).toBe("○○○○○○○●");
    expect(p.run(300)["leds"]).toBe("○○○○●○○○");
    const s = p.run(800 - 360 + 150 * 5 + 60);
    expect(s["leds"]).toBe("○○○○○●○●");
    expect(s["latches"]).toBe(1 + 8 + 6);
  });
  it("RS-485: the thermometer answers; asked by another number, nobody does", () => {
    const p = bootPart("max485", { celsius: -4.5 });
    p.run(1500);
    expect(p.last()).toBe("temperatura: -4.5");
    expect(p.state()).toMatchObject({ asked: 2, answered: 2, bad: 0, deaf: 0 });
    const other = bootPart("max485", { id: 2 });
    other.run(500);
    expect(other.last()).toBe("error: el equipo 1 no contesta");
    expect(other.state()["asked"]).toBe(0);
  });
  it("RFM95W: hears the other node, loses it with another factor, and sends only when it is told", () => {
    const p = bootPart("rfm95w", { snr: -6 });
    p.run(1200);
    expect(p.last()).toBe("llega: T=21.5 #1  senal -123 dBm, sobre el ruido -6.0 dB");
    expect(p.state()).toMatchObject({ received: 1, missed: 0, sent: 0, mhz: 915 });
    p.dev.input({ factor: 12 });
    p.run(2000);
    expect(p.state()).toMatchObject({ received: 1, missed: 1, why: "factor", sent: 0 });
    p.machine.writeSerial([..."e"].map((c) => c.charCodeAt(0)));
    p.run(300);
    expect([p.last(), p.state()["sent"]]).toEqual(["enviado", 1]);
  });
  it("GPS: finds its place from hot; under a roof it says so", () => {
    const p = bootPart("neo-6m");
    p.run(3200);
    expect(p.last()).toMatch(/^satelites: 8 {2}lat 51\.4778\d {2}lon -0\.0014\d$/);
    expect(p.text()).not.toContain("error");
    p.dev.input({ satellites: 2 });
    p.run(1200);
    expect(p.last()).toBe("satelites: 2  sin posicion: a cielo abierto");
  });
});
