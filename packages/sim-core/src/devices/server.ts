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
//   in:  {"type":"pace","rate":0.1} (Línea T: simulated per wall-clock time with --pace, 0 paused) |
//        {"type":"timing","mode":"ideal"} | {"type":"i2c","model":"bme688","address":118,"values":{…}}
//        | {"type":"device-input","id":"rc522","values":{"card":0}}   (Etapa 27.4: SPI parts)
//        | {"type":"device","id":"system","model":"pca-arm","pins":{…},"options":{…}}   (C3.3: a part beside the board)
//   out: {"type":"i2c-log","entries":[…]} | {"type":"speed","ratio":1} | {"type":"devices","ready":true}
//        | {"type":"volts","pin":1,"mv":1850}   (P6: for the bridge, that puts it on the ADC)
//        | {"type":"spi-log","entries":[…]} | {"type":"display","id":"tft",…} | {"type":"device","id":…,"state":{…}}
// The logs go out at most every 50 ms of wall time, in batches of 200 entries (I2C_LOG_BATCH),
// like the WebAssembly engine's; a display's changed rectangle at most every 50 ms too.

import { createServer, type Socket } from "node:net";
import { readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { DEVICE_MODELS, type DeviceModel } from "../parts/devices.ts";
import { Pacer } from "../pace.ts";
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
// C3.5: what the microSD holds outlives a reset of the board, as on the bench: a file beside the socket,
// which goes with the emulator's container.
const cardPath = `${socketPath}.card`;
let keptWrites = 0;
function keptCard(): Uint8Array | undefined {
  try {
    return readFileSync(cardPath);
  } catch {
    return undefined; // the first run: a new card
  }
}
function keepCard(): void {
  const card = host.cardContents();
  if (!card || card.writes === keptWrites) return;
  keptWrites = card.writes;
  writeFileSync(`${cardPath}.new`, card.contents());
  renameSync(`${cardPath}.new`, cardPath);
}
const card = keptCard();
const host = new DeviceHost((clock) => emulatedBoard(boardId, clock), { mode, ...(card ? { card } : {}), ...(seedArg === undefined ? {} : { seed: Number(seedArg) }) });

host.onVolts((pin, mv) => send({ type: "volts", pin, mv }));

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
  for (const p of host.partStates()) send({ type: "device", ...p });
  keepCard();
  sendDisplays();
}, 50).unref();

// C3.14: a reset stops this process (SIGTERM). What the program was told is written must still be there.
process.on("SIGTERM", () => {
  keepCard();
  process.exit(0);
});

const isRecord = (v: unknown, of: "string" | "number"): boolean => typeof v === "object" && v !== null && Object.values(v).every((x) => typeof x === of);

createInterface({ input: process.stdin }).on("line", (line) => {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return;
  }
  if (m["type"] === "timing" && (m["mode"] === "real" || m["mode"] === "ideal")) host.setMode(m["mode"]);
  else if (m["type"] === "pace" && typeof m["rate"] === "number" && m["rate"] >= 0) setPace(m["rate"]);
  else if (m["type"] === "i2c" && I2C_MODELS.includes(m["model"] as I2cModelName) && typeof m["address"] === "number" && typeof m["values"] === "object" && m["values"]) {
    host.setValues(host.defaultI2cPort(), m["model"] as I2cModelName, m["address"], m["values"] as Record<string, number>, {
      ...(m["raw"] === undefined ? {} : { raw: m["raw"] as Record<string, number> | null }),
      ...(m["calibration"] === undefined ? {} : { calibration: m["calibration"] as never }),
    });
  } else if (m["type"] === "device" && typeof m["id"] === "string" && DEVICE_MODELS.includes(m["model"] as DeviceModel) && isRecord(m["pins"], "string")) {
    host.addPart(m["id"], m["model"] as DeviceModel, m["pins"] as Record<string, string>, isRecord(m["options"], "number") ? (m["options"] as Record<string, number>) : {});
  } else if (m["type"] === "device-input" && typeof m["id"] === "string" && typeof m["values"] === "object" && m["values"]) {
    const values = Object.fromEntries(Object.entries(m["values"] as Record<string, unknown>).filter(([, v]) => typeof v === "number")) as Record<string, number>;
    host.deviceInput(m["id"], values);
  } else if (m["type"] === "display-refresh") {
    sendDisplays(true);
  }
});
process.stdin.on("end", () => process.exit(0));

/** Where virtual and wall time were last in step: the first frame, a change of pace, or a run that fell behind. */
let step: { wall: number; virtualUs: number } | null = null;
let speedFrom: { wall: number; virtualUs: number } | null = null;
let lastUs = 0;
const pacer = new Pacer({ now: () => performance.now(), timer: (ms) => new Promise((done) => setTimeout(done, ms)) });

/** Línea T, T1.3: simulated per wall-clock time; 0 holds the next reply, and with it the emulator. */
function setPace(rate: number): void {
  step = null;
  speedFrom = null;
  pacer.set(rate);
}

/** Holds a reply so that virtual time does not run ahead of the wall clock (times the pace). */
async function hold(atUs: number): Promise<void> {
  const now = performance.now();
  if (speedFrom === null) speedFrom = { wall: now, virtualUs: atUs };
  else if (now - speedFrom.wall >= 1000) {
    send({ type: "speed", ratio: Math.round(((atUs - speedFrom.virtualUs) / 1000 / (now - speedFrom.wall)) * 100) / 100 });
    speedFrom = { wall: now, virtualUs: atUs };
  }
  const since = lastUs;
  lastUs = atUs;
  if (!pace) return;
  if (pacer.rate === 0) {
    // Paused: what is left of this step waits for the page, then for its own time.
    await pacer.wait((atUs - since) / 1000);
    step = null;
  }
  if (step === null) step = { wall: performance.now(), virtualUs: atUs };
  const ahead = (atUs - step.virtualUs) / 1000 - (performance.now() - step.wall) * pacer.rate;
  // A run that fell behind (a slow host) does not sprint to catch up: it starts again from here.
  if (ahead < -100) step = { wall: performance.now(), virtualUs: atUs };
  if (ahead > 1) await pacer.wait(ahead);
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
        await hold(r.atUs);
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
