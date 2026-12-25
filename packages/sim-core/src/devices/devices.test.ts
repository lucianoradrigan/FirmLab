import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Mcp3008 } from "../sensors/spi.ts";
import { framed } from "../spi/bus-device.ts";
import { crc7, crc16, SdCard } from "../spi/sd-card.ts";
import { emulatedBoard, SENSOR_BOARD, stm32Pin } from "./boards.ts";
import { DEV_OP, DEV_STATUS, decodeRequests, encodeReply, encodeRequest } from "./frames.ts";
import { DeviceHost } from "./host.ts";

const ns = (ms: number) => BigInt(Math.round(ms * 1e6));
const req = (op: number, ms: number, payload: number[] = [], bus = 0) => decodeRequests(encodeRequest(op, bus, ns(ms), payload)).requests[0]!;

/** A register read the way i2c_master does it: START+address(W), register, reSTART(R), n bytes, STOP. */
function readRegs(host: DeviceHost, at: number, address: number, reg: number, n: number, pins = [8, 9], bus = 0): number[] | null {
  if (host.handle(req(DEV_OP.i2cStart, at, [address, 0, ...pins], bus)).status !== DEV_STATUS.ok) {
    host.handle(req(DEV_OP.i2cStop, at, [], bus));
    return null;
  }
  host.handle(req(DEV_OP.i2cWrite, at + 0.03, [reg], bus));
  host.handle(req(DEV_OP.i2cStart, at + 0.05, [address, 1, ...pins], bus));
  const bytes = Array.from(host.handle(req(DEV_OP.i2cRead, at + 0.08, [n, 1], bus)).payload ?? []);
  host.handle(req(DEV_OP.i2cStop, at + 0.1, [], bus));
  return bytes;
}

function writeReg(host: DeviceHost, at: number, address: number, reg: number, value: number): boolean {
  const ok = host.handle(req(DEV_OP.i2cStart, at, [address, 0, 8, 9])).status === DEV_STATUS.ok;
  if (ok) host.handle(req(DEV_OP.i2cWrite, at + 0.03, [reg, value]));
  host.handle(req(DEV_OP.i2cStop, at + 0.06));
  return ok;
}

describe("device server frames (Etapa 27.0)", () => {
  it("round-trips a request and keeps an incomplete frame for the next chunk", () => {
    const a = encodeRequest(DEV_OP.i2cWrite, 1, 1_234_567n, [0xd0, 0x01]);
    const b = encodeRequest(DEV_OP.i2cStop, 1, 2_000_000n);
    const joined = new Uint8Array([...a, ...b.slice(0, 5)]);
    const first = decodeRequests(joined);
    expect(first.requests).toEqual([{ op: DEV_OP.i2cWrite, bus: 1, atUs: 1234.567, payload: new Uint8Array([0xd0, 0x01]) }]);
    expect(first.rest.length).toBe(5);
    const second = decodeRequests(new Uint8Array([...first.rest, ...b.slice(5)]));
    expect(second.requests.map((r) => r.op)).toEqual([DEV_OP.i2cStop]);
    expect(Array.from(encodeReply({ status: 1, payload: [7] }))).toEqual([1, 0, 1, 0, 7]);
  });

  it("refuses a frame longer than the protocol allows", () => {
    const bad = encodeRequest(DEV_OP.i2cWrite, 0, 0n);
    bad[2] = 0xff;
    bad[3] = 0xff;
    expect(() => decodeRequests(bad)).toThrow(/too long/);
  });
});

describe("device host (Etapa 27.0)", () => {
  it("answers on the board's pins with sim-core's models, and NACKs other pins and empty addresses", () => {
    const host = new DeviceHost(emulatedBoard("esp32-s3-devkitc1"));
    expect(readRegs(host, 10, 0x76, 0xd0, 1)).toEqual([0x61]); // BME688 chip id
    expect(readRegs(host, 11, 0x68, 0x00, 1)).toEqual([0x24]); // BMI270 chip id
    expect(readRegs(host, 12, 0x50, 0x00, 1)).toBeNull();
    expect(readRegs(host, 13, 0x76, 0xd0, 1, [4, 5])).toBeNull(); // the sensor board is on GPIO 8/9
    expect(readRegs(host, 14, 0x76, 0xd0, 1, [0xff, 0xff])).toBeNull(); // SDA not routed to any pin
  });

  it("puts the NUCLEO's BME688 on I2C1, the bus Renode's controller sends (Etapa 27B)", () => {
    const host = new DeviceHost(emulatedBoard("nucleo-g474re"));
    // Renode does not model the pins' alternate functions: FirmLabI2C.cs sends 0xFF for them.
    expect(readRegs(host, 10, 0x76, 0xd0, 1, [0xff, 0xff], 1)).toEqual([0x61]);
    expect(readRegs(host, 11, 0x68, 0x00, 1, [0xff, 0xff], 1)).toBeNull(); // only the BME688 is wired
    expect(readRegs(host, 12, 0x76, 0xd0, 1, [0xff, 0xff], 0)).toBeNull(); // there is no bus 0
    expect(host.defaultI2cPort()).toBe(1); // where the page's `i2c` messages go
    expect(new DeviceHost(emulatedBoard("esp32-s3-devkitc1")).defaultI2cPort()).toBe(0);
  });

  it("wires the SPI parts on the NUCLEO's SPI1, chip-selects on the Arduino connector (Etapa 27B.3)", () => {
    expect([stm32Pin("A", 0), stm32Pin("B", 6), stm32Pin("C", 7), stm32Pin("A", 8)]).toEqual([0, 22, 39, 8]);
    const spi = emulatedBoard("nucleo-g474re").spi ?? [];
    expect(spi.map((w) => w.host)).toEqual([1]);
    expect(spi[0]!.devices.map((d) => [d.id, d.cs, d.dc ?? null, d.irq ?? null])).toEqual([
      ["st7789", 22, 39, null],
      ["rc522", 9, null, 10], // C3.6: its IRQ to D2
      ["mcp3008", 8, null, null],
    ]);
  });

  it("leaves D2 to the sketch until the NUCLEO's reader is selected, and then tells its IRQ line (C3.6)", () => {
    const host = new DeviceHost(emulatedBoard("nucleo-g474re"));
    const gpio = (out: bigint) => {
      const payload = new Uint8Array(16);
      const view = new DataView(payload.buffer);
      view.setBigUint64(0, out, true);
      view.setBigUint64(8, (1n << 9n) | (1n << 8n), true);
      return payload;
    };
    const at = (atUs: number, op: number, payload = new Uint8Array()) => host.handle({ op, bus: 1, atUs, payload }).pins ?? [];
    expect(at(1, DEV_OP.gpio, gpio((1n << 9n) | (1n << 8n)))).toEqual([]);
    expect(at(2, DEV_OP.gpio, gpio(1n << 9n))).toEqual([]); // the MCP3008, not the reader
    expect(at(3, DEV_OP.time)).toEqual([]);
    expect(at(4, DEV_OP.gpio, gpio(1n << 8n))).toEqual([[10, 1]]); // the reader: idle high
    expect(at(5, DEV_OP.time)).toEqual([]);
  });

  it("follows the emulator's clock: the BMI270 NACKs during its measured reset, in real mode only", () => {
    const real = new DeviceHost(emulatedBoard("esp32-s3-devkitc1"), { mode: "real" });
    expect(writeReg(real, 100, 0x68, 0x7e, 0xb6)).toBe(true); // soft reset
    expect(readRegs(real, 100.5, 0x68, 0x00, 1)).toBeNull(); // 0.5 ms later: still resetting
    expect(readRegs(real, 103, 0x68, 0x00, 1)).toEqual([0x24]); // the measured 1.8 ms have passed
    const ideal = new DeviceHost(emulatedBoard("esp32-s3-devkitc1"), { mode: "ideal" });
    expect(writeReg(ideal, 100, 0x68, 0x7e, 0xb6)).toBe(true);
    expect(readRegs(ideal, 100.5, 0x68, 0x00, 1)).toEqual([0x24]);
  });

  it("logs each message with the emulator's time, the same way on every run", () => {
    const run = () => {
      const host = new DeviceHost(emulatedBoard("esp32-s3-devkitc1"), { seed: 7 });
      const log: string[] = [];
      host.onI2c((t) => log.push(`${t.atUs.toFixed(3)} ${t.address.toString(16)} ${t.op} ${t.ack ? "ACK" : "NACK"} ${t.bytes.join(",")}`));
      for (const s of SENSOR_BOARD) readRegs(host, 1 + s.address / 10, s.address, 0, 2);
      writeReg(host, 50, 0x68, 0x7e, 0xb6);
      readRegs(host, 50.2, 0x68, 0, 1);
      return log;
    };
    const first = run();
    expect(first).toEqual(run());
    expect(first).toContain("50000.000 68 write ACK 126,182");
    expect(first).toContain("50200.000 68 write NACK ");
  });

  it("takes the student's values as the WebAssembly engine does", () => {
    const host = new DeviceHost(emulatedBoard("esp32-s3-devkitc1"), { mode: "ideal" });
    expect(host.setValues(0, "fxl6408", 0x44, { in7: 0 })).toBe(true);
    expect(host.setValues(0, "bme688", 0x10, {})).toBe(false); // not an address the part takes
    expect(readRegs(host, 1, 0x44, 0x0f, 1)?.[0]! & 0x80).toBe(0); // FXL6408 input status, IO7 low
  });

  it("sends SPI bytes only to the device whose chip-select is low", () => {
    const adc = new Mcp3008(3.3);
    adc.setVolts(2, 1.65);
    const host = new DeviceHost({ i2c: [], spi: [{ host: 2, devices: [{ cs: 10, id: "mcp3008", device: framed(adc) }] }] });
    const xfer = (at: number) => Array.from(host.handle(req(DEV_OP.spiXfer, at, [0x01, 0xa0, 0x00], 2)).payload ?? []);
    expect(xfer(1)).toEqual([0xff, 0xff, 0xff]); // nobody selected: MISO floats high
    host.handle(req(DEV_OP.spiCs, 2, [0, 0, 10], 2));
    expect(xfer(3)).toEqual([0x00, 0x02, 0x00]); // channel 2 at VREF/2 = 512
    host.handle(req(DEV_OP.spiCs, 4, [0, 1, 10], 2));
    expect(xfer(5)).toEqual([0xff, 0xff, 0xff]);
  });
});

describe("device server process (Etapa 27.0)", () => {
  it("serves frames on a Unix socket and logs on stdout", async () => {
    const dir = mkdtempSync(join(tmpdir(), "devsrv-"));
    const socketPath = join(dir, "dev.sock");
    const server = spawn(process.execPath, [join(import.meta.dirname, "server.ts"), "--socket", socketPath, "--board", "esp32-s3-devkitc1"], { stdio: ["pipe", "pipe", "inherit"] });
    let out = "";
    server.stdout.on("data", (d: Buffer) => (out += d.toString()));
    try {
      await waitFor(() => out.includes('"ready":true'));
      const socket = connect(socketPath);
      const replies: Buffer[] = [];
      socket.on("data", (d: Buffer) => replies.push(d));
      socket.write(
        Buffer.concat([
          encodeRequest(DEV_OP.i2cStart, 0, 1_000_000n, [0x76, 0, 8, 9]),
          encodeRequest(DEV_OP.i2cWrite, 0, 1_030_000n, [0xd0]),
          encodeRequest(DEV_OP.i2cStart, 0, 1_050_000n, [0x76, 1, 8, 9]),
          encodeRequest(DEV_OP.i2cRead, 0, 1_080_000n, [1, 1]),
          encodeRequest(DEV_OP.i2cStop, 0, 1_100_000n),
        ]),
      );
      await waitFor(() => Buffer.concat(replies).length >= 24);
      const bytes = Array.from(Buffer.concat(replies));
      // START ACK, with the RC522's IRQ at rest (GPIO13 high, Etapa 27.4); WRITE ACK, 1 byte taken;
      // reSTART ACK; READ 0x61; STOP.
      expect(bytes).toEqual([0, 1, 0, 0, 13, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0x61, 0, 0, 0, 0]);
      await waitFor(() => out.includes('"i2c-log"'));
      expect(out).toContain('"address":118,"op":"read","reg":208,"ack":true,"bytes":[97]');
      socket.destroy();
    } finally {
      server.kill();
    }
  });

  // C3.14: the program was told «written»; a reset right after must not take it back.
  it("keeps the microSD's last block when it is stopped at once", async () => {
    const socketPath = join(mkdtempSync(join(tmpdir(), "devsrv-")), "dev.sock");
    const server = spawn(process.execPath, [join(import.meta.dirname, "server.ts"), "--socket", socketPath, "--board", "esp32-s3-devkitc1"], { stdio: ["pipe", "pipe", "inherit"] });
    let out = "";
    server.stdout.on("data", (d: Buffer) => (out += d.toString()));
    try {
      await waitFor(() => out.includes('"ready":true'));
      server.stdin.write(`${JSON.stringify({ type: "device", id: "sd", model: "sd-card", pins: { CS: "10" } })}\n`);
      await waitFor(() => out.includes('"id":"sd"'));
      const socket = connect(socketPath);
      let got = 0;
      socket.on("data", (d: Buffer) => (got += d.length));
      const command = (n: number, arg = 0) => {
        const c = [0x40 | n, (arg >>> 24) & 0xff, (arg >>> 16) & 0xff, (arg >>> 8) & 0xff, arg & 0xff];
        return [...c, (crc7(c) << 1) | 1, ...new Array<number>(10).fill(0xff)];
      };
      const data = Array.from({ length: 512 }, (_, i) => (i * 13) & 0xff);
      const c = crc16(data);
      const send = async (bytes: number[]) => {
        for (let i = 0; i < bytes.length; i += 64) {
          const part = bytes.slice(i, i + 64);
          const want = got + 4 + part.length;
          socket.write(encodeRequest(DEV_OP.spiXfer, 2, 1_000_000n, part));
          await waitFor(() => got >= want);
        }
      };
      socket.write(encodeRequest(DEV_OP.spiCs, 2, 1_000_000n, [0, 0, 10]));
      await waitFor(() => got >= 5);
      for (const start of [command(0), command(8, 0x1aa), command(55), command(41, 0x40000000), command(24, 5000)]) await send(start);
      await send([0xfe, ...data, c >> 8, c & 0xff, 0xff, 0xff, 0xff, 0xff]);
      server.kill("SIGTERM");
      await new Promise((done) => server.once("exit", done));
      const kept = readFileSync(`${socketPath}.card`);
      const at = Array.from({ length: kept.length / 516 }, (_, i) => i * 516).find((i) => kept.readUInt32LE(i) === 5000);
      expect(at).toBeDefined();
      expect(Array.from(kept.subarray(at! + 4, at! + 516))).toEqual(data);
      socket.destroy();
    } finally {
      server.kill();
    }
  });
});

async function waitFor(ok: () => boolean, ms = 10_000): Promise<void> {
  const until = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > until) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}

// C3.3: the systems' parts beside an emulated board.
describe("a part beside the board (C3.3)", () => {
  const board = (id: string) => new DeviceHost(emulatedBoard(id));
  const pcaWrite = (host: DeviceHost, at: number, bytes: number[], bus = 0) => {
    const ok = host.handle(req(DEV_OP.i2cStart, at, [0x40, 0, 8, 9], bus)).status === DEV_STATUS.ok;
    if (ok) host.handle(req(DEV_OP.i2cWrite, at + 0.03, bytes, bus));
    host.handle(req(DEV_OP.i2cStop, at + 0.4, [], bus));
    return ok;
  };
  it.each([["esp32-s3-devkitc1", 0], ["nucleo-g474re", 1]] as const)("%s: the PCA9685 answers once it is put there, and the arm follows its pulses in the emulator's time", (id, bus) => {
    const host = board(id);
    expect(pcaWrite(host, 1, [0x00, 0x10], bus)).toBe(false);
    expect(host.addPart("system", "pca-arm", { SDA: "PB9", SCL: "PB8" })).toBe(id.startsWith("nucleo"));
    if (bus === 0) expect(host.addPart("system", "pca-arm", { SDA: "8", SCL: "9" })).toBe(true);
    for (const bytes of [[0x00, 0x10], [0xfe, 121], [0x00, 0x20]]) expect(pcaWrite(host, 2, bytes, bus)).toBe(true);
    // the base at 45°: 135° of its servo, 2000 µs
    pcaWrite(host, 5, [0x06, 0, 0, Math.round(2000 * 4096 * 50.03e-6) & 0xff, Math.round(2000 * 4096 * 50.03e-6) >> 8], bus);
    host.handle(req(DEV_OP.time, 60, [], bus));
    const soon = (host.partStates()[0]!.state["joints"] as number[])[0]!;
    expect(soon).toBeGreaterThan(10);
    expect(soon).toBeLessThan(30); // 60° in 0.16 s: it is on its way
    host.handle(req(DEV_OP.time, 500, [], bus));
    const [there] = host.partStates();
    expect(there).toMatchObject({ id: "system", state: { prescale: 121, limit: false } });
    expect((there!.state["joints"] as number[])[0]).toBeCloseTo(45, 0);
    expect(host.partStates()).toEqual([]);
  });
  const gpio = (host: DeviceHost, at: number, out: bigint, en: bigint) => {
    const bytes = (v: bigint) => Array.from({ length: 8 }, (_, i) => Number((v >> BigInt(8 * i)) & 0xffn));
    host.handle(req(DEV_OP.gpio, at, [...bytes(out), ...bytes(en)]));
  };
  it("a stepper driver counts the edges with their times: too fast without a ramp, it loses steps", () => {
    const [STEP, DIR, EN] = [4n, 5n, 6n].map((n) => 1n << n) as [bigint, bigint, bigint];
    const turn = (rate: number) => {
      const host = board("esp32-s3-devkitc1");
      expect(host.addPart("system", "step-dir", { STEP: "4", DIR: "5", ENABLE: "6" }, { microsteps: 16 })).toBe(true);
      const all = STEP | DIR | EN;
      gpio(host, 0, DIR, all);
      const every = 1000 / (rate * 16);
      for (let i = 1; i <= 3200; i++) {
        gpio(host, i * every, DIR | STEP, all);
        gpio(host, i * every + 0.003, DIR, all);
      }
      return host.partStates()[0]!.state;
    };
    expect(turn(250)).toMatchObject({ asked: 3200, position: 3200, lost: 0, short: 0 });
    expect(turn(900)["lost"]).toBeGreaterThan(0);
  });
  it("a motor's encoder comes back in the reply to the time: every edge once, in order, 5 ms later", () => {
    const host = board("esp32-s3-devkitc1");
    expect(host.handle(req(DEV_OP.time, 5)).payload).toHaveLength(0);
    expect(host.addPart("system", "encoder-motor", { A: "4", B: "5", AIN1: "6", AIN2: "7", PWMA: "15", STBY: "16" })).toBe(true);
    gpio(host, 6, (1n << 6n) | (1n << 16n), (1n << 6n) | (1n << 7n) | (1n << 16n));
    const u32 = (v: number) => [0, 8, 16, 24].map((s) => (v >>> s) & 0xff);
    host.handle(req(DEV_OP.pwm, 6, [15, 1, ...u32(50_000), ...u32(25_000)])); // 20 kHz, half
    let count = 0;
    let state = 0;
    let last = 0;
    for (let t = 10; t <= 1500; t += 5) {
      const plan = host.handle(req(DEV_OP.time, t)).payload as Uint8Array;
      const view = new DataView(plan.buffer);
      expect(view.getUint32(0, true)).toBe(5_000_000);
      for (let i = 4; i < plan.length; i += 6) {
        const at = t * 1e6 + view.getUint32(i, true);
        expect(at).toBeGreaterThanOrEqual(last);
        last = at;
        const bit = plan[i + 4] === 4 ? 1 : 2;
        const next = plan[i + 5] ? state | bit : state & ~bit;
        // forwards: 0 → A → A and B → B → 0
        if (next !== state) count += [0, 1, 3, 2][([0, 1, 3, 2].indexOf(state) + 1) % 4] === next ? 1 : -1;
        state = next;
      }
    }
    const s = host.partStates()[0]!.state;
    expect(s["rpm"]).toBeCloseTo(100, 0);
    expect(count).toBe(s["count"]);
    expect(count).toBeGreaterThan(3000);
  });
  it("refuses a part the board cannot have, and a pin that is not its own", () => {
    expect(board("nucleo-g474re").addPart("s", "step-dir", { STEP: "PA8", DIR: "PA9" })).toBe(false);
    expect(board("esp32-s3-devkitc1").addPart("s", "hc-sr04", { TRIG: "4", ECHO: "5" })).toBe(false);
    expect(board("esp32-s3-devkitc1").addPart("s", "step-dir", { STEP: "PD3", DIR: "5" })).toBe(false);
    expect(board("im-v2").addPart("s", "pca-arm", {})).toBe(false);
  });
});

// C3.5: the microSD as sdspi_host.c talks to it.
describe("a virtual microSD in SPI mode (C3.5)", () => {
  const card = (kept?: Uint8Array) => {
    const sd = new SdCard(kept);
    const pad = (n: number) => new Array<number>(n).fill(0xff);
    /** A command and the bytes after it, R1 found as the drivers do: the first one with bit 7 clear. */
    const cmd = (n: number, arg = 0, more = 0) => {
      const c = [0x40 | n, (arg >>> 24) & 0xff, (arg >>> 16) & 0xff, (arg >>> 8) & 0xff, arg & 0xff];
      sd.exchange([...c, (crc7(c) << 1) | 1]);
      const back = sd.exchange(pad(10 + more)).slice(n === 12 ? 1 : 0);
      return back.slice(back.findIndex((b) => b < 0x80));
    };
    const block = (bytes: number[]) => {
      const at = bytes.indexOf(0xfe);
      const data = bytes.slice(at + 1, at + 513);
      expect(crc16(data)).toBe(((bytes[at + 513] ?? 0) << 8) | (bytes[at + 514] ?? 0));
      return data;
    };
    const start = () => {
      sd.select();
      const said = [cmd(0)[0], cmd(8, 0x1aa).slice(0, 5), cmd(59, 1)[0], cmd(55)[0], cmd(41, 0x40000000)[0], cmd(58).slice(0, 2)];
      return said;
    };
    return { sd, cmd, block, start, pad };
  };
  it("the frame's CRCs are the specification's own examples", () => {
    expect((crc7([0x40, 0, 0, 0, 0]) << 1) | 1).toBe(0x95);
    expect((crc7([0x48, 0, 0, 1, 0xaa]) << 1) | 1).toBe(0x87);
    expect(crc16(new Array(512).fill(0xff))).toBe(0x7fa1);
  });
  it("starts up as an SDHC card, and tells its size", () => {
    const { cmd, start } = card();
    expect(start()).toEqual([0x01, [0x01, 0, 0, 0x01, 0xaa], 0x01, 0x01, 0x00, [0x00, 0xc0]]);
    const csd = cmd(9, 0, 20).slice(1);
    const at = csd.indexOf(0xfe);
    const size = (((csd[at + 8] ?? 0) & 0x3f) << 16) | ((csd[at + 9] ?? 0) << 8) | (csd[at + 10] ?? 0);
    expect((size + 1) * 1024 * 512).toBe(3_974_103_040);
    expect(cmd(5)[0]).toBe(0x04); // no SDIO
  });
  it("writes blocks, one and several, reads them back, and refuses a bad CRC", () => {
    const { sd, cmd, block, start, pad } = card();
    start();
    const data = Array.from({ length: 512 }, (_, i) => (i * 7) & 0xff);
    const c = crc16(data);
    expect(cmd(24, 5000)[0]).toBe(0);
    sd.exchange([0xfe, ...data, c >> 8, c & 0xff]);
    expect(sd.exchange(pad(4))).toEqual([0x05, 0, 0, 0xff]);
    expect(cmd(24, 5001)[0]).toBe(0);
    sd.exchange([0xfe, ...data, 0, 0]);
    expect(sd.exchange(pad(1))[0]).toBe(0x0b);
    expect(cmd(25, 5001)[0]).toBe(0);
    for (let i = 0; i < 2; i++) {
      sd.exchange([0xfc, ...data, c >> 8, c & 0xff]);
      expect(sd.exchange(pad(3))[0]).toBe(0x05);
    }
    sd.exchange([0xfd, ...pad(4)]);
    expect(block(cmd(17, 5000, 520).slice(1))).toEqual(data);
    const many = cmd(18, 5001, 1040).slice(1);
    expect(block(many)).toEqual(data);
    expect(block(many.slice(many.indexOf(0xfe) + 515))).toEqual(data);
    expect(cmd(12)[0]).toBe(0);
    expect(cmd(17, 0x7fffffff)[0]).toBe(0x20);
    expect(sd.writes).toBe(3);
    // what was written is still there in the next run
    const again = card(sd.contents());
    again.start();
    expect(again.block(again.cmd(17, 5002, 520).slice(1))).toEqual(data);
  });
  it("takes the socket of the display on its chip-select, and only once", () => {
    const host = new DeviceHost(emulatedBoard("esp32-s3-devkitc1"));
    expect(host.addPart("sd", "sd-card", { CS: "10" })).toBe(true);
    expect(host.addPart("otra", "sd-card", { CS: "10" })).toBe(false);
    expect(host.spiDevice("st7789")).toBeNull();
    expect(host.partStates()).toEqual([{ id: "sd", state: { files: "[]", writes: 0, reads: 0 } }]);
  });
});
