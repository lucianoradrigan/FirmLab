// Etapa 27.0: the device server. Runs in Node inside the emulator's container, next to QEMU (or
// Renode), on sim-core's own TypeScript (Node strips the types): no build step, no dependency.
//
//   node server.ts --socket /tmp/qemu/dev.sock --board esp32-s3-devkitc1 [--mode real|ideal] [--seed n] [--pace]
//
// --pace: the emulator runs deterministic and as fast as it can (QEMU: -icount sleep=off); its
// clock reaches this process at least every 10 ms of virtual time, and the reply waits until the
// wall clock has caught up. That keeps the run at real time without making it depend on the
// host's speed: the same firmware gives the same log, paced or not. Once a second, `speed`
// tells the page the ratio of virtual to wall time, as the other engines do.
//
// The emulator connects to the Unix socket and speaks frames.ts. The bridge talks to this
// process by stdin and stdout, one JSON object per line, in the shape of the emulator protocol
// (protocol.ts) without `v`:
//   in:  {"type":"timing","mode":"ideal"} | {"type":"i2c","model":"bme688","address":118,"values":{…}}
//        | {"type":"device-input","id":"rc522","values":{"card":0}}   (Etapa 27.4: SPI parts)
//   out: {"type":"i2c-log","entries":[…]} | {"type":"speed","ratio":1} | {"type":"devices","ready":true}
//        | {"type":"spi-log","entries":[…]} | {"type":"display","id":"tft",…} | {"type":"device","id":…,"state":{…}}
// The logs go out at most every 50 ms of wall time, in batches of 200 entries (I2C_LOG_BATCH),
// like the WebAssembly engine's; a display's changed rectangle at most every 50 ms too.

import { createServer, type Socket } from "node:net";
import { unlinkSync } from "node:fs";
import { createInterface } from "node:readline";
import { I2C_MODELS, type I2cModelName } from "../sensors/catalog.ts";
import type { TimingMode } from "../sensors/timing.ts";
import { emulatedBoard } from "./boards.ts";
import { DEV_OP, decodeRequests, encodeReply } from "./frames.ts";
import { DeviceHost } from "./host.ts";
import { St7789 } from "../spi/st7789.ts";

const I2C_LOG_BATCH = 200;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function send(message: object): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

const socketPath = arg("socket") ?? "/tmp/dev.sock";
const boardId = arg("board") ?? "esp32-s3-devkitc1";
const mode: TimingMode = arg("mode") === "ideal" ? "ideal" : "real";
const seedArg = arg("seed");
const pace = process.argv.includes("--pace");
const host = new DeviceHost((clock) => emulatedBoard(boardId, clock), { mode, ...(seedArg === undefined ? {} : { seed: Number(seedArg) }) });

let log: object[] = [];
let dropped = 0;
host.onI2c((t) => {
  if (log.length >= I2C_LOG_BATCH) {
    dropped++;
    return;
  }
  log.push({ at: t.atUs / 1000, address: t.address, op: t.op, reg: t.reg, ack: t.ack, bytes: [...t.bytes] });
});
let spiLog: object[] = [];
let spiDropped = 0;
host.onSpi((t) => {
  if (spiLog.length >= I2C_LOG_BATCH) {
    spiDropped++;
    return;
  }
  spiLog.push({ at: t.atUs / 1000, host: t.host, cs: t.cs, id: t.id, count: t.count, out: [...t.out], in: [...t.in] });
});

/** A display's changed rectangle: RGB565 big-endian, base64 (what a canvas draws). */
function sendDisplays(all = false): void {
  for (const part of host.spiParts()) {
    if (!(part.device instanceof St7789)) continue;
    const tft = part.device;
    const { frame, state } = all ? { frame: tft.full(), state: { on: tft.on, sleeping: tft.sleeping, inverted: tft.inverted } } : tft.take();
    if (state) send({ type: "device", id: part.id, state });
    if (!frame) continue;
    const bytes = Buffer.alloc(frame.pixels.length * 2);
    frame.pixels.forEach((v, i) => bytes.writeUInt16BE(v, i * 2));
    send({ type: "display", id: part.id, width: tft.viewWidth, height: tft.viewHeight, x: frame.x, y: frame.y, w: frame.w, h: frame.h, rgb565: bytes.toString("base64") });
  }
}

setInterval(() => {
  if (log.length > 0 || dropped > 0) send({ type: "i2c-log", entries: log, ...(dropped ? { dropped } : {}) });
  if (spiLog.length > 0 || spiDropped > 0) send({ type: "spi-log", entries: spiLog, ...(spiDropped ? { dropped: spiDropped } : {}) });
  log = [];
  dropped = 0;
  spiLog = [];
  spiDropped = 0;
  sendDisplays();
}, 50).unref();

createInterface({ input: process.stdin }).on("line", (line) => {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return;
  }
  if (m["type"] === "timing" && (m["mode"] === "real" || m["mode"] === "ideal")) host.setMode(m["mode"]);
  else if (m["type"] === "i2c" && I2C_MODELS.includes(m["model"] as I2cModelName) && typeof m["address"] === "number" && typeof m["values"] === "object" && m["values"]) {
    host.setValues(host.defaultI2cPort(), m["model"] as I2cModelName, m["address"], m["values"] as Record<string, number>, {
      ...(m["raw"] === undefined ? {} : { raw: m["raw"] as Record<string, number> | null }),
      ...(m["calibration"] === undefined ? {} : { calibration: m["calibration"] as never }),
    });
  } else if (m["type"] === "device-input" && typeof m["id"] === "string" && typeof m["values"] === "object" && m["values"]) {
    const values = Object.fromEntries(Object.entries(m["values"] as Record<string, unknown>).filter(([, v]) => typeof v === "number")) as Record<string, number>;
    host.deviceInput(m["id"], values);
  } else if (m["type"] === "display-refresh") {
    sendDisplays(true);
  }
});
process.stdin.on("end", () => process.exit(0));

/** Wall-clock ms when virtual time 0 would have been, set by the first frame. */
let wallZero: number | null = null;
let speedFrom: { wall: number; virtualUs: number } | null = null;

/** How long to hold a reply so that virtual time does not run ahead of the wall clock. */
function holdMs(atUs: number): number {
  const now = performance.now();
  if (wallZero === null) wallZero = now - atUs / 1000;
  if (speedFrom === null) speedFrom = { wall: now, virtualUs: atUs };
  else if (now - speedFrom.wall >= 1000) {
    send({ type: "speed", ratio: Math.round(((atUs - speedFrom.virtualUs) / 1000 / (now - speedFrom.wall)) * 100) / 100 });
    speedFrom = { wall: now, virtualUs: atUs };
  }
  if (!pace) return 0;
  const ahead = wallZero + atUs / 1000 - now;
  // A run that fell behind (a slow host) does not sprint to catch up: it starts again from here.
  if (ahead < -100) wallZero = now - atUs / 1000;
  return ahead > 1 ? ahead : 0;
}

function serve(socket: Socket): void {
  let pending = new Uint8Array(0);
  let busy = Promise.resolve();
  socket.on("data", (chunk: Buffer) => {
    const data = new Uint8Array(pending.length + chunk.length);
    data.set(pending);
    data.set(chunk, pending.length);
    const { requests, rest } = decodeRequests(data);
    pending = rest;
    // In order: the emulator waits for each reply before it sends the next request.
    busy = busy.then(async () => {
      for (const r of requests) {
        const answer = host.handle(r);
        if (r.op === DEV_OP.spiPost) continue; // posted: the emulator does not wait for a reply
        const reply = encodeReply(answer);
        const wait = holdMs(r.atUs);
        if (wait > 0) await new Promise((done) => setTimeout(done, wait));
        socket.write(reply);
      }
    });
  });
  socket.on("error", () => socket.destroy());
}

try {
  unlinkSync(socketPath);
} catch {
  // not there yet
}
createServer(serve).listen(socketPath, () => send({ type: "devices", ready: true, board: boardId, mode }));
