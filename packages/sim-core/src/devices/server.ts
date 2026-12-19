// Etapa 27.0: the device server. Runs in Node inside the emulator's container, next to QEMU (or
// Renode), on sim-core's own TypeScript (Node strips the types): no build step, no dependency.
//
//   node server.ts --socket /tmp/qemu/dev.sock --board esp32-s3-devkitc1 [--mode real|ideal] [--seed n]
//
// The emulator connects to the Unix socket and speaks frames.ts. The bridge talks to this
// process by stdin and stdout, one JSON object per line, in the shape of the emulator protocol
// (protocol.ts) without `v`:
//   in:  {"type":"timing","mode":"ideal"} | {"type":"i2c","model":"bme688","address":118,"values":{…}}
//   out: {"type":"i2c-log","entries":[…]} | {"type":"spi-log",…} | {"type":"devices","ready":true}
// The log goes out at most every 50 ms of wall time, in batches of 200 entries (I2C_LOG_BATCH),
// like the WebAssembly engine's.

import { createServer, type Socket } from "node:net";
import { unlinkSync } from "node:fs";
import { createInterface } from "node:readline";
import { I2C_MODELS, type I2cModelName } from "../sensors/catalog.ts";
import type { TimingMode } from "../sensors/timing.ts";
import { emulatedBoard } from "./boards.ts";
import { decodeRequests, encodeReply } from "./frames.ts";
import { DeviceHost } from "./host.ts";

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
const host = new DeviceHost(emulatedBoard(boardId), { mode, ...(seedArg === undefined ? {} : { seed: Number(seedArg) }) });

let log: object[] = [];
let dropped = 0;
host.onI2c((t) => {
  if (log.length >= I2C_LOG_BATCH) {
    dropped++;
    return;
  }
  log.push({ at: t.atUs / 1000, address: t.address, op: t.op, reg: t.reg, ack: t.ack, bytes: [...t.bytes] });
});
setInterval(() => {
  if (log.length === 0 && dropped === 0) return;
  send({ type: "i2c-log", entries: log, ...(dropped ? { dropped } : {}) });
  log = [];
  dropped = 0;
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
    host.setValues(0, m["model"] as I2cModelName, m["address"], m["values"] as Record<string, number>, {
      ...(m["raw"] === undefined ? {} : { raw: m["raw"] as Record<string, number> | null }),
      ...(m["calibration"] === undefined ? {} : { calibration: m["calibration"] as never }),
    });
  }
});
process.stdin.on("end", () => process.exit(0));

function serve(socket: Socket): void {
  let pending = new Uint8Array(0);
  socket.on("data", (chunk: Buffer) => {
    const data = new Uint8Array(pending.length + chunk.length);
    data.set(pending);
    data.set(chunk, pending.length);
    const { requests, rest } = decodeRequests(data);
    pending = rest;
    const replies = requests.map((r) => encodeReply(host.handle(r)));
    if (replies.length) socket.write(Buffer.concat(replies));
  });
  socket.on("error", () => socket.destroy());
}

try {
  unlinkSync(socketPath);
} catch {
  // not there yet
}
createServer(serve).listen(socketPath, () => send({ type: "devices", ready: true, board: boardId, mode }));
