// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CalibrationSchema, calibrationRegisters } from "@firmlab/pack-schema/sensor-model";
import { PROTOCOL_VERSION, type ServerMessage } from "@firmlab/sim-core/protocol";
import { type ModelSpec, readingValues, SensorModelEngine } from "@firmlab/sim-core/sensors";
import { loadPyodide } from "pyodide";
import { describe, expect, it } from "vitest";
import { PI_WHEELS, servePi, usesNumpy } from "./pi-engine";
import { GUIDED } from "@/content/guided";
import { EXAMPLES } from "@/domain/codegen/examples";
import { generateProject } from "@/domain/codegen/generate";
import { sourcesFrom } from "@/platform/codegen-sources";
import { catalog } from "@/platform/module-registry";

// Etapa 14.3: the Pi engine with the real Pyodide (npm, in Node) and the real gpiozero wheel: the
// pin bridge, the fake smbus2 and spidev, and the page's inputs reaching Python mid-run.

const web = resolve(__dirname, "../../../..");
const index = `${resolve(web, "node_modules/pyodide")}/`;
const python = Object.fromEntries(
  ["firmlab_pi.py", "smbus2.py", "spidev.py", "serial.py", "paho/__init__.py", "paho/mqtt/__init__.py", "paho/mqtt/client.py"].map((f) => [f, readFileSync(resolve(__dirname, "python", f), "utf8")]),
);

function start(code: string, extra: Record<string, string> = {}) {
  const messages: ServerMessage[] = [];
  const toWorker: ((event: { data: unknown }) => void)[] = [];
  let done: () => void = () => {};
  const finished = new Promise<void>((r) => {
    done = r;
  });
  servePi(
    {
      postMessage: (m) => {
        const message = JSON.parse(m) as ServerMessage;
        messages.push(message);
        if (message.type === "status") done();
      },
      addEventListener: (_t, l) => toWorker.push(l),
    },
    {
      // NumPy (Etapa 18.7) comes from vendor/pi, as the site serves it: never from a CDN.
      loadRuntime: (i) => loadPyodide({ indexURL: i, packageCacheDir: resolve(web, "vendor/pi") }),
      fetchBytes: (url) => {
        const name = url.split("/").pop() ?? "";
        expect(PI_WHEELS).toContain(name);
        const b = readFileSync(resolve(web, "vendor/pi", name));
        return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
      },
      fetchText: () =>
        Promise.resolve(JSON.stringify({ files: { ...extra, "main.py": code }, entry: "main.py", index, revision: "c04170" })),
      python,
      now: () => performance.now(),
    },
  );
  const send = (m: object) => toWorker.forEach((l) => l({ data: JSON.stringify({ v: PROTOCOL_VERSION, ...m }) }));
  send({ type: "load", board: "raspberry-pi-5", format: "py", url: "program.json", features: ["caps", "uart"] });
  const serial = () => messages.flatMap((m) => (m.type === "serial" ? [m.data] : [])).join("");
  const pins = (pin: string) => messages.flatMap((m) => (m.type === "pin" && m.pin === pin ? [m.state] : []));
  const status = () => messages.find((m) => m.type === "status");
  const ready = () => messages.some((m) => m.type === "ready");
  const caps = () => messages.find((m) => m.type === "capabilities");
  return { messages, send, finished, serial, pins, status, ready, caps };
}

// Etapa 18.1: these tests send the program a message while it runs (a button, a console line,
// Stop). Without JSPI (Node before 24.23, Safari) time.sleep waits busy in the same thread, so the
// message never arrives and the test would block the event loop for good: vitest's own timeout
// cannot fire. The page does not let a program run without JSPI (Etapa 15.3), so here they are
// skipped, and say so, instead of hanging. `make check` runs in firmlab/web (Node 24.23, with JSPI).
const JSPI = typeof (WebAssembly as unknown as { Suspending?: unknown }).Suspending === "function";
const itWithJspi = it.runIf(JSPI);

describe("the Raspberry Pi in Pyodide (Etapa 14.3)", { timeout: 60_000 }, () => {
  it.runIf(!JSPI)("this Node has no JSPI: the 5 tests that message a running program are skipped (Etapa 18.1)", () => {
    expect(JSPI).toBe(false);
  });
  it("drives the LED pin through gpiozero's mock pins, prints, and ends", async () => {
    const pi = start(
      "from gpiozero import LED, PWMLED\nimport time\nled = LED(17)\nfor _ in range(3):\n    led.toggle()\n    time.sleep(0.01)\npwm = PWMLED(18)\npwm.value = 0.25\nprint('done')\n",
    );
    await pi.finished;
    expect(pi.serial()).toContain("done");
    // Set up off, three toggles; at the end gpiozero closes the devices, as on a real Pi.
    expect(pi.pins("GPIO17").map((s) => (s.kind === "digital" ? s.level : -1)).slice(0, 4)).toEqual([0, 1, 0, 1]);
    expect(pi.pins("GPIO18")).toContainEqual({ kind: "pwm", hz: 100, duty: 0.25 });
    expect(pi.status()).toMatchObject({ state: "halted", reason: "program_ended" });
  });

  itWithJspi("a button pressed on the page reaches Python while it sleeps", async () => {
    const pi = start(
      "from gpiozero import Button, LED\nimport time\nb = Button(2)\nled = LED(17)\nb.when_pressed = led.on\nprint('waiting')\nwhile not led.is_lit:\n    time.sleep(0.01)\nprint('lit')\n",
    );
    // Pressed only once the program listens: a button already held at start has no press edge,
    // as on a real Pi.
    await expect.poll(pi.serial, { timeout: 30_000 }).toContain("waiting");
    pi.send({ type: "input", pin: "GPIO2", value: 0 });
    await pi.finished;
    expect(pi.serial()).toContain("lit");
    expect(pi.pins("GPIO17")).toContainEqual({ kind: "digital", level: 1 });
  });

  it("smbus2 reads the TMP102 model (RPI-23's transaction) and spidev the MCP3008 (RPI-22's)", async () => {
    const pi = start(
      [
        "from smbus2 import SMBus, i2c_msg",
        "import spidev",
        "with SMBus(1) as bus:",
        "    w = i2c_msg.write(0x48, [0]); r = i2c_msg.read(0x48, 2); bus.i2c_rdwr(w, r)",
        "    b0, b1 = list(r); print('temp', (((b0 << 8) | b1) >> 4) * 0.0625)",
        "    try:\n        bus.read_byte_data(0x50, 0)\n    except OSError as e:\n        print('nack', e.errno)",
        "s = spidev.SpiDev(); s.open(0, 0)",
        "rx = s.xfer2([1, 0x80, 0]); print('code', ((rx[1] & 3) << 8) | rx[2])",
      ].join("\n"),
    );
    pi.send({ type: "i2c", model: "tmp102", address: 0x48, values: { celsius: 30.5 } });
    pi.send({ type: "input", pin: "CH0", value: 3.3 / 4 });
    await pi.finished;
    expect(pi.serial()).toContain("temp 30.5");
    expect(pi.serial()).toContain("nack 121");
    expect(pi.serial()).toContain("code 256");
  });

  // Línea T, T3.6: pyserial's calls, with a board (here, the test) at the other end of the wire.
  itWithJspi("pyserial talks to what is wired to /dev/serial0", async () => {
    const pi = start(
      [
        "import serial, time",
        "port = serial.Serial('/dev/serial0', 115200, timeout=0.05)",
        "t = time.monotonic(); print('empty', port.readline(), 0.04 < time.monotonic() - t < 0.2)",
        "try:\n    serial.Serial('/dev/ttyACM0')\nexcept serial.SerialException as e:\n    print('usb', e.errno)",
        "try:\n    port.write('text')\nexcept TypeError:\n    print('bytes only')",
        "port.timeout = 5",
        "print('sent', port.write(b'ping 1\\n')); port.flush()",
        "print('line', port.readline())",
        "while port.in_waiting < 4: pass",
        "print('two', port.read(2), 'left', port.in_waiting)",
        "print('until', port.read_until(b'\\xff'))",
        "with serial.Serial('/dev/ttyAMA0', 9600, parity=serial.PARITY_EVEN) as p: print(p.is_open)",
        "print('end')",
      ].join("\n"),
    );
    pi.send({ type: "uart-open", port: "serial0", on: true });
    const sent = () => pi.messages.flatMap((m) => (m.type === "uart-tx" ? m.bytes : []));
    await expect.poll(() => String.fromCharCode(...sent()), { timeout: 30_000 }).toBe("ping 1\n");
    pi.send({ type: "uart-rx", port: "serial0", bytes: [...new TextEncoder().encode("pong 1\n"), 1, 2] });
    await expect.poll(pi.serial).toContain("line");
    pi.send({ type: "uart-rx", port: "serial0", bytes: [3, 0, 255] });
    await pi.finished;
    const text = pi.serial();
    for (const line of ["empty b'' True", "usb 2", "bytes only", "sent 7", "line b'pong 1\\n'", "two b'\\x01\\x02' left 3", "until b'\\x03\\x00\\xff'", "True", "end"]) expect(text).toContain(line);
    expect(pi.messages.filter((m) => m.type === "uart-config")).toMatchObject([
      { port: "serial0", baud: 115200, dataBits: 8, parity: "none", stopBits: 1 },
      { port: "serial0", baud: 9600, parity: "even" },
    ]);
  });

  // Etapa 16.3, the gold test on the Pi: the block's driver (packs/blocks/bme688-smbus), as the
  // student copies it to the Pi, against sim-core's BME688 model through the fake smbus2.
  it("the bme688-smbus block reads the BME688 model through smbus2", async () => {
    const block = readFileSync(resolve(web, "../../packs/blocks/bme688-smbus/bme688_smbus.py"), "utf8");
    const pi = start(
      [
        "from smbus2 import SMBus",
        "from bme688_smbus import BME688",
        "sensor = BME688(SMBus(1), 0x77)",
        "first = sensor.read()",
        "r = sensor.read()",
        "print('bme688', r['temperature_c'], round(r['pressure_hpa'], 1), round(r['humidity_pct'], 1), r['gas_ohm'] is not None)",
        "print('first gas', first['gas_ohm'] is not None)",
      ].join("\n"),
      { "bme688_smbus.py": block },
    );
    pi.send({ type: "i2c", model: "bme688", address: 0x77, values: { celsius: 24.75, hpa: 987.6, rh: 61.5 } });
    await pi.finished;
    expect(pi.serial()).toContain("bme688 24.75 987.6 61.5 True");
    // Etapa 18.4, real timing (the default): the first heated measurement after the reset is not
    // stable (heat_stab_r = 0), as on the IM-V2, and the block reports no gas.
    expect(pi.serial()).toContain("first gas False");
  });

  // Etapa 17.3, end to end: a sensor model (a replay with its chip's calibration) → the BME688
  // register model → the bme688-smbus block's driver in Python → the value the capture wrote.
  it("a sensor model reaches the bme688-smbus driver, with its chip's calibration and raw codes", async () => {
    const packs = resolve(web, "../../packs/components/bme688");
    const model = JSON.parse(readFileSync(resolve(packs, "models/bme688-reproduccion-sintetico/model.json"), "utf8")) as ModelSpec;
    const csv = readFileSync(resolve(packs, "models/bme688-reproduccion-sintetico/data.csv"), "utf8");
    const calibration = calibrationRegisters(CalibrationSchema.parse(JSON.parse(readFileSync(resolve(packs, "calibracion/chip-sintetico.json"), "utf8"))));
    const reading = new SensorModelEngine(model, { csv }).sample(120);
    const block = readFileSync(resolve(web, "../../packs/blocks/bme688-smbus/bme688_smbus.py"), "utf8");
    const pi = start(
      [
        "from smbus2 import SMBus",
        "from bme688_smbus import BME688",
        "r = BME688(SMBus(1), 0x77).read()",
        "print('bme688 %.2f %.1f %.1f' % (r['temperature_c'], r['pressure_hpa'], r['humidity_pct']))",
      ].join("\n"),
      { "bme688_smbus.py": block },
    );
    pi.send({
      type: "i2c",
      model: "bme688",
      address: 0x77,
      values: readingValues("bme688", reading),
      raw: reading.raw,
      calibration: { registros: calibration.registros ?? {} },
    });
    await pi.finished;
    const [, t = "", p = "", h = ""] = /bme688 (\S+) (\S+) (\S+)/.exec(pi.serial()) ?? [];
    expect(Number(t)).toBeCloseTo(reading.values["temp"] ?? 0, 1);
    expect(Number(p)).toBeCloseTo(reading.values["press"] ?? 0, 0);
    expect(Number(h)).toBeCloseTo(reading.values["hum"] ?? 0, 0);
  });

  // Etapa 16.4, lab RPI-BME: the block's example as the lab runs it, matched by its guided check.
  it("runs lab RPI-BME's main.py and passes its guided check", async () => {
    const dir = resolve(web, "../../packs/blocks/bme688-smbus");
    const pi = start(readFileSync(resolve(dir, "example/main.py"), "utf8"), {
      "bme688_smbus.py": readFileSync(resolve(dir, "bme688_smbus.py"), "utf8"),
    });
    pi.send({ type: "i2c", model: "bme688", address: 0x77, values: { celsius: 22, hpa: 1013.25, rh: 45 } });
    await pi.finished;
    const check = GUIDED["RPI-BME"]?.find((s) => s.id === "run")?.check;
    expect(check?.kind).toBe("serial");
    if (check?.kind === "serial") expect(pi.serial()).toMatch(new RegExp(check.pattern));
    expect(pi.serial()).toContain("22.00 C");
  }, 30_000);

  // Etapa 16.6: the mqtt-telemetry-sub, telemetry-codec and telemetry-store blocks, unchanged,
  // on the browser's paho stand-in: a node publishes protobuf telemetry and a retained config.
  // Etapa 18.5, the golden tests of time on the Pi: time.monotonic() is the simulated clock, the
  // BME688's forced measurement takes the 118.9 ms the bench measured (heater 300 °C, 100 ms), a
  // read without waiting gets the empty registers, and the BMI270 NACKs during its reset (OSError
  // 121, errno EREMOTEIO, as smbus2 raises on the Pi).
  const TIMED = [
    "from smbus2 import SMBus",
    "import time",
    "bus = SMBus(1)",
    "bus.write_byte_data(0x77, 0x64, 0x59)  # gas_wait_0: 25 x 4 = 100 ms",
    "bus.write_byte_data(0x77, 0x5A, 0x80)  # res_heat_0",
    "bus.write_byte_data(0x77, 0x71, 0x20)  # run_gas",
    "t0 = time.monotonic()  # before the trigger: the computing time after it counts, as on a CPU",
    "bus.write_byte_data(0x77, 0x74, 0x25)  # forced",
    "early = bus.read_i2c_block_data(0x77, 0x22, 3)",
    "while not bus.read_byte_data(0x77, 0x1D) & 0x80:",
    "    time.sleep(0.001)",
    "print('waited %.0f ms' % ((time.monotonic() - t0) * 1000))",
    "print('early', early, 'late', bus.read_i2c_block_data(0x77, 0x22, 3))",
    // The BMI270 NACKs for 1.8 ms after a soft reset (measured). PiClock counts the interpreter's
    // own time, as a CPU would, and on a loaded machine one Python call can take longer than that
    // window: try the reset a few times, as a driver that polls would (Etapa 28.1.9).
    "nacked = 0",
    "for attempt in range(5):",
    "    bus.write_byte_data(0x68, 0x7E, 0xB6)",
    "    try:",
    "        bus.read_byte_data(0x68, 0x00)",
    "    except OSError as e:",
    "        nacked = e.errno",
    "        break",
    "    time.sleep(0.003)",
    "print('nack %d' % nacked if nacked else 'ack')",
    "time.sleep(0.003)",
    "print('id', hex(bus.read_byte_data(0x68, 0x00)))",
  ].join("\n");

  for (const mode of ["real", "ideal"] as const) {
    it(`timing ${mode}: ${mode === "real" ? "the measurement takes 119 ms, an early read is empty, the reset NACKs" : "all at once"}`, async () => {
      const pi = start(TIMED);
      pi.send({ type: "timing", mode });
      pi.send({ type: "i2c", model: "bme688", address: 0x77, values: { celsius: 22 } });
      pi.send({ type: "i2c", model: "bmi270", address: 0x68, values: {} });
      await pi.finished;
      const out = pi.serial();
      expect(out, out).toContain("id 0x24");
      const waited = Number(/waited (\d+) ms/.exec(out)?.[1]);
      if (mode === "real") {
        // 118.9 ms of measurement, plus the loop's own computing time on the wall clock (PiClock
        // counts it, as a CPU would): a few ms alone, more on a loaded machine.
        expect(waited).toBeGreaterThanOrEqual(118);
        expect(waited).toBeLessThanOrEqual(250);
        expect(out).toContain("early [0, 0, 0]");
        expect(out).not.toMatch(/late \[0, 0, 0\]/);
        expect(out).toContain("nack 121");
      } else {
        // No measurement wait at all: only the loop's own computing time on the wall clock, a
        // few ms alone and more on a loaded machine or a CI runner; far from the 119 ms of real.
        expect(waited).toBeLessThan(40);
        expect(out).not.toContain("early [0, 0, 0]");
        expect(out).toContain("ack\n");
      }
    });
  }

  it("timing real: the bme688-smbus block (it waits for new_data) still reads right", async () => {
    const block = readFileSync(resolve(web, "../../packs/blocks/bme688-smbus/bme688_smbus.py"), "utf8");
    const pi = start(
      ["from smbus2 import SMBus", "from bme688_smbus import BME688", "r = BME688(SMBus(1), 0x77).read()", "print('t %.2f' % r['temperature_c'])"].join("\n"),
      { "bme688_smbus.py": block },
    );
    pi.send({ type: "timing", mode: "real" });
    pi.send({ type: "i2c", model: "bme688", address: 0x77, values: { celsius: 24.75 } });
    await pi.finished;
    expect(pi.serial()).toContain("t 24.75");
  });

  // Etapa 18.7 (D4): RPI-26 as the handbook wrote it, with NumPy loaded because it imports it.
  // Línea T, T2d: SYS-08 on the Pi: the lab's own program, the PCA9685 model and the arm behind it.
  itWithJspi("runs SYS-08's Python: 50.03 Hz, a place within 2 mm, and what it cannot reach", async () => {
    const pi = start(readFileSync(resolve(web, "../../packs/firmware/arduino-uno-r3/labs/SYS-08/pi/main.py"), "utf8"));
    pi.send({ type: "device", id: "system", model: "pca-arm", pins: { SDA: "GPIO2", SCL: "GPIO3" } });
    const arm = () => pi.messages.flatMap((m) => (m.type === "device" ? [m.state] : [])).at(-1) ?? {};
    await expect.poll(pi.serial, { timeout: 30_000 }).toContain("en casa");
    expect(pi.serial()).toContain("preescalador 121, 50.03 Hz");
    pi.send({ type: "serial", data: "punto 120 40 60\n" });
    await expect.poll(pi.serial, { timeout: 10_000 }).toMatch(/angulos: 18\.4/);
    // the servos arrive a moment after the last point
    await expect.poll(() => Math.max(...([["x", 120], ["y", 40], ["z", 60]] as const).map(([k, v]) => Math.abs(Number(arm()[k]) - v))), { timeout: 3000 }).toBeLessThan(2);
    expect(arm()).toMatchObject({ prescale: 121, refused: 0, limit: false });
    pi.send({ type: "serial", data: "punto 300 0 60\npunto 130 0 100\npunto 1 2\n" });
    await expect.poll(pi.serial, { timeout: 5000 }).toContain("punto pide tres numeros");
    expect(pi.serial()).toMatch(/inalcanzable: muy lejos[\s\S]*inalcanzable: limite del eje/);
    pi.send({ type: "stop" });
    await pi.finished;
  });

  it("runs RPI-26 with NumPy: the 125 Hz peak and an RMS of √2", async () => {
    const code = readFileSync(resolve(web, "../../packs/courses/firmware-v9/source/lab_projects/09_expanded/RPI-26/main.py"), "utf8");
    const pi = start(code);
    await pi.finished;
    expect(pi.status()).toMatchObject({ state: "halted", reason: "program_ended" });
    const [dc, rms, peak, amp] = pi.serial().trim().split(/\s+/).map(Number);
    expect(dc).toBeCloseTo(0.3, 6);
    expect(rms).toBeCloseTo(Math.SQRT2, 9);
    expect(Math.abs((peak ?? 0) - 125)).toBeLessThan(1000 / 1024);
    expect(amp).toBeGreaterThan(1.8);
  });

  it("loads NumPy only for a program that imports it", () => {
    expect(usesNumpy({ "main.py": "import numpy as np\n" })).toBe(true);
    expect(usesNumpy({ "main.py": "x = 1\n", "dsp.py": "  from numpy.fft import rfft\n" })).toBe(true);
    expect(usesNumpy({ "main.py": "# numpy is not used\nimport math\n" })).toBe(false);
  });

  it("runs the MQTT subscriber block on the paho stand-in, with the codec and SQLite", async () => {
    const blocks = resolve(web, "../../packs/blocks");
    const read = (f: string) => readFileSync(resolve(blocks, f), "utf8");
    const pi = start(
      [
        "import paho.mqtt.client as mqtt",
        "import telemetry_codec as codec",
        "from telemetry_store import TelemetryStore",
        "from telemetry_subscriber import TelemetrySubscriber",
        "store = TelemetryStore(':memory:')",
        "gw = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id='gateway')",
        "sub = TelemetrySubscriber(gw, store=store)",
        "gw.connect('localhost', 1883)",
        "gw.loop_start()",
        "node = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id='nodo-1')",
        "node.connect('192.168.1.50')",
        "for seq in (0, 1, 3):",
        "    node.publish('firmlab/nodo-1/telemetria', codec.encode(codec.TELEMETRY, {'node': 'nodo-1', 'seq': seq, 'temperature_c': 21.5}), qos=1)",
        "sub.send_config('nodo-1', {'version': 2, 'send_interval_ms': 500})",
        "late = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id='nodo-1-late')",
        "got = []",
        "late.on_message = lambda c, u, m: got.append((m.topic, m.retain, codec.decode(m.payload)[1]['version']))",
        "late.connect('localhost'); late.subscribe('firmlab/+/config', qos=1); late.loop_start()",
        "print('losses', store.losses())",
        "print('retained', got)",
        "print('match', mqtt.topic_matches_sub('firmlab/#', 'firmlab/a/b'), mqtt.topic_matches_sub('firmlab/+', 'firmlab/a/b'))",
      ].join("\n"),
      {
        "telemetry_codec.py": read("telemetry-codec/telemetry_codec.py"),
        "telemetry_store.py": read("telemetry-store/telemetry_store.py"),
        "telemetry_subscriber.py": read("mqtt-telemetry-sub/telemetry_subscriber.py"),
      },
    );
    await pi.finished;
    expect(pi.serial()).toContain("retained [('firmlab/nodo-1/config', True, 2)]");
    expect(pi.serial()).toContain("match True False");
    expect(pi.serial()).toContain("losses {'nodo-1': {'received': 3, 'expected': 4, 'lost': 1}}");
  }, 30_000);

  itWithJspi("runs the handbook's RPI-25 as written: console lines reach sys.stdin, SQLite stores them", async () => {
    const lab = resolve(web, "../../packs/courses/firmware-v9/source/lab_projects/09_expanded/RPI-25/main.py");
    const pi = start(readFileSync(lab, "utf8"));
    await expect.poll(pi.ready, { timeout: 30_000 }).toBe(true);
    pi.send({ type: "serial", data: '{"node":"n1","boot":"b1","seq":1,"t_us":5,"value":2.5}\n' });
    pi.send({ type: "serial", data: '{"node":"n1","boot":"b1","seq":"x","t_us":5,"value":1}\n' });
    await expect.poll(pi.serial, { timeout: 10_000 }).toContain("reject: invalid counter");
    expect(pi.status()).toBeUndefined();
  });

  // Etapa 20.4: the program the generator writes for the Pi runs as written in this engine; only
  // the number of turns is cut down, so that it ends.
  it("runs the generated Pi programs: the pins, the BME688 and the sensor network's gateway", async () => {
    const packs = resolve(web, "../../packs");
    const read = (f: string) => readFileSync(resolve(packs, f), "utf8");
    const blockFiles = Object.fromEntries(
      ["bme688-smbus/bme688_smbus.py", "telemetry-codec/telemetry_codec.py", "telemetry-store/telemetry_store.py", "mqtt-telemetry-sub/telemetry_subscriber.py"].map((f) => [`packs/blocks/${f}`, read(`blocks/${f}`)]),
    );
    const src = sourcesFrom(blockFiles, {});
    const program = (id: string) => {
      const ex = EXAMPLES[id];
      if (!ex) throw new Error(id);
      const r = generateProject(ex.state, catalog, src, { name: ex.name, moduleText: (m) => m.name });
      const pi = r.ok ? r.boards.find((b) => b.family === "python") : undefined;
      if (!pi) throw new Error("no Pi program");
      const { "main.py": main = "", ...rest } = pi.files;
      return { main: main.replace("VUELTAS = None", "VUELTAS = 2").replace(/PERIOD_S = .*/, "PERIOD_S = 0.01").replace('"telemetria.db"', '":memory:"'), rest };
    };
    const solo = program("pi");
    const pi = start(solo.main, Object.fromEntries(Object.entries(solo.rest).filter(([f]) => f.endsWith(".py"))));
    pi.send({ type: "i2c", model: "bme688", address: 0x77, values: { celsius: 24.75, hpa: 987.6, rh: 61.5 } });
    await pi.finished;
    expect(pi.status()).toMatchObject({ state: "halted", reason: "program_ended" });
    expect(pi.serial()).toContain("bme688: 24.75 C  987.60 hPa  61.5 %HR");
    expect(pi.pins("GPIO17")).toContainEqual({ kind: "digital", level: 1 });

    const net = program("sensor-network");
    const gw = start(net.main, Object.fromEntries(Object.entries(net.rest).filter(([f]) => f.endsWith(".py"))));
    await gw.finished;
    expect(gw.status()).toMatchObject({ state: "halted", reason: "program_ended" });
    expect(gw.serial()).toContain("proyecto «Red de sensores»");
  }, 60_000);

  it("reports the student's error with the line in their file", async () => {
    const pi = start("x = 1\nprint(y)\n");
    await pi.finished;
    expect(pi.serial()).toMatch(/File ".*main\.py", line 2/);
    expect(pi.status()).toMatchObject({ state: "error", reason: "NameError: name 'y' is not defined" });
  });

  // Etapa 15.3: Stop asks first; the program ends as with Ctrl+C and the worker answers, so the
  // page can terminate it while it waits (Firefox logs an error if it is cut mid-WebAssembly).
  itWithJspi("Stop ends a while True that never sleeps, as Ctrl+C does, and says so", async () => {
    const pi = start("print('spin')\nx = 0\ntry:\n    while True:\n        x += 1\nfinally:\n    print('cleaned', x > 0)\n");
    await expect.poll(pi.serial, { timeout: 30_000 }).toContain("spin");
    pi.send({ type: "stop" });
    await pi.finished;
    expect(pi.serial()).toContain("cleaned True");
    expect(pi.status()).toMatchObject({ state: "halted", reason: "stopped" });
  });

  itWithJspi("Stop ends a loop that sleeps", async () => {
    const pi = start("import time\nprint('on')\nwhile True:\n    time.sleep(0.05)\n");
    await expect.poll(pi.serial, { timeout: 30_000 }).toContain("on");
    pi.send({ type: "stop" });
    await pi.finished;
    expect(pi.status()).toMatchObject({ state: "halted", reason: "stopped" });
  });

  itWithJspi("a button reaches a loop that never sleeps", async () => {
    const pi = start(
      "from gpiozero import Button\nb = Button(2)\nprint('waiting')\nwhile not b.is_pressed:\n    pass\nprint('pressed')\n",
    );
    await expect.poll(pi.serial, { timeout: 30_000 }).toContain("waiting");
    pi.send({ type: "input", pin: "GPIO2", value: 0 });
    await pi.finished;
    expect(pi.serial()).toContain("pressed");
    expect(pi.status()).toMatchObject({ state: "halted", reason: "program_ended" });
  });
});

describe("the Pi follows the page's pace (Línea T, T1.3)", () => {
  it.skipIf(!JSPI)("a sleep lasts ms / rate on the wall clock and ms for the program; paused, it waits", async () => {
    const run = start(`import time
print("go", flush=True)
a = time.monotonic()
time.sleep(0.4)
print(f"slept {time.monotonic() - a:.1f}", flush=True)
time.sleep(0.3)
print("end", flush=True)
`);
    while (!run.serial().includes("go")) await new Promise((r) => setTimeout(r, 10));
    expect(run.caps()).toMatchObject({ pause: true, rate: { min: 0.1, max: 4 } });
    const from = performance.now();
    run.send({ type: "pace", rate: 0.25 });
    while (!run.serial().includes("slept")) await new Promise((r) => setTimeout(r, 10));
    expect(performance.now() - from).toBeGreaterThan(1300);
    expect(run.serial()).toContain("slept 0.4");
    run.send({ type: "pace", rate: 0 });
    await new Promise((r) => setTimeout(r, 1500));
    expect(run.serial()).not.toContain("end");
    run.send({ type: "pace", rate: 4 });
    await run.finished;
    expect(run.serial()).toContain("end");
  }, 60_000);

  // C4.2: the guided labs against the handbook's programs. Three things of each: the solution ticks every step
  // that checks itself; the program as it comes ticks none that asks for work; a usual mistake ticks nothing new.
  describe("the Raspberry Pi labs, step by step (C4.2)", () => {
    const main = (id: string) => readFileSync(resolve(web, `../../packs/courses/firmware-v9/source/lab_projects/09_expanded/${id}/main.py`), "utf8");
    const change = (code: string, ...pairs: [string, string][]) =>
      pairs.reduce((out, [a, b]) => {
        expect(out.split(a).length, a).toBe(2);
        return out.replace(a, () => b);
      }, code);
    const ticked = (id: string, text: string) =>
      (GUIDED[id] ?? []).flatMap((s) => (s.check.kind === "serial" && new RegExp(s.check.pattern).test(text) ? [s.id] : []));

    it("RPI-23: the sign, the lost sensor, and nothing ticked by the silent program", async () => {
      const quick = (code: string) => change(code, ["range(60)", "range(3)"], ["time.sleep(1)", "time.sleep(0.01)"]);
      const run = async (code: string, celsius: number) => {
        const pi = start(quick(code));
        pi.send({ type: "i2c", model: "tmp102", address: 0x48, values: { celsius } });
        await pi.finished;
        return ticked("RPI-23", pi.serial());
      };
      const plain = main("RPI-23");
      const solved = change(plain, ["writer.writerow([t, read_temp(bus), 1])", "celsius = read_temp(bus)\n            writer.writerow([t, celsius, 1])\n            print(celsius, 1)"], ["writer.writerow([t, '', 0])", "writer.writerow([t, '', 0])\n            print('?', 0)"]);
      expect(await run(plain, 25)).toEqual([]);
      expect(await run(solved, 25)).toEqual(["show"]);
      expect(await run(solved, -10)).toEqual(["cold"]);
      expect(await run(change(solved, ["    if code & 0x800:\n        code -= 0x1000\n", ""]), -10)).toContain("sign");
      expect(await run(change(solved, ["ADDR = 0x48", "ADDR = 0x49"]), 25)).toEqual(["lost"]);
    }, 120_000);

    itWithJspi("RPI-25: a repetition, a restart and two bad records", async () => {
      const plain = main("RPI-25");
      const insert = "(node,boot,seq,ts,value,time.time_ns()))\n";
      const solved = change(plain, [insert, `${insert}            print(db.execute('SELECT COUNT(*) FROM samples').fetchone()[0], 'rows')\n`]);
      const line = (over: object) => ({ type: "serial", data: `${JSON.stringify({ node: "n1", boot: "b1", seq: 1, t_us: 5, value: 2.5, ...over })}\n` });
      const session = async (code: string) => {
        const pi = start(code);
        await expect.poll(pi.ready, { timeout: 30_000 }).toBe(true);
        return pi;
      };
      const pi = await session(solved);
      const says = async (over: object, text: RegExp) => {
        pi.send(line(over));
        await expect.poll(pi.serial, { timeout: 10_000 }).toMatch(text);
        return ticked("RPI-25", pi.serial());
      };
      expect(await says({}, /1 rows/)).toEqual(["count"]);
      expect(await says({}, /1 rows\s+1 rows/)).toEqual(["count", "twice"]);
      expect(await says({ boot: "b2" }, /2 rows/)).toEqual(["count", "twice", "reboot"]);
      expect(await says({ seq: "x" }, /counter/)).toEqual(["count", "twice", "reboot", "counter"]);
      expect(await says({ value: "nan" }, /invalid value/)).toEqual(["count", "twice", "reboot", "counter", "nan"]);

      const silent = await session(plain);
      silent.send(line({}));
      silent.send(line({}));
      silent.send(line({ seq: "x" }));
      await expect.poll(silent.serial, { timeout: 10_000 }).toMatch(/counter/);
      expect(ticked("RPI-25", silent.serial())).toEqual(["counter"]);

      // without OR IGNORE the repetition ends the program, as the step's hint says
      const strict = await session(change(solved, ["INSERT OR IGNORE", "INSERT"]));
      strict.send(line({}));
      strict.send(line({}));
      await strict.finished;
      expect(strict.serial()).toContain("IntegrityError");
      expect(ticked("RPI-25", strict.serial())).toEqual(["count"]);
    }, 180_000);

    it("RPI-28: the base line, the slow tail, and one run refused", async () => {
      const last = "print(benchmark(lambda: sum(i*i for i in range(1000))))";
      const run = async (task: string, slowEach: number) => {
        const uneven = `calls = 0\n    def uneven():\n        global calls\n        calls += 1\n        if calls % ${slowEach} == 0:\n            time.sleep(0.005)\n    `;
        const pi = start(change(main("RPI-28"), [last, uneven + task]));
        await pi.finished;
        return ticked("RPI-28", pi.serial());
      };
      expect(await run(last, 10)).toEqual(["baseline"]);
      expect(await run("print(benchmark(uneven))", 10)).toEqual(["baseline", "tail"]);
      expect(await run("print(benchmark(uneven))", 50)).toEqual(["baseline"]); // 2 % slow: only the maximum shows it
      expect(await run("print(benchmark(uneven, runs=1))", 10)).toEqual(["few"]);
    }, 180_000);

    it("RPI-26: the bins, the window, the folded tone and the broken window", async () => {
      const run = async (...pairs: [string, string][]) => {
        const pi = start(change(main("RPI-26"), ...pairs));
        await pi.finished;
        return ticked("RPI-26", pi.serial());
      };
      const tone = (hz: string): [string, string] => ["2*np.pi*125*t", `2*np.pi*${hz}*t`];
      expect(await run()).toEqual(["reference"]);
      expect(await run(tone("127.4"))).toEqual(["between"]);
      expect(await run(tone("127.4"), ["N = 1024", "N = 4096"])).toEqual(["longer"]);
      expect(await run(tone("600"))).toEqual(["alias"]);
      expect(await run(tone("600"), ["N = 1024", "N = 4096"])).toEqual(["alias"]);
      expect(await run(["    dc,rms,peak,amp = features(x,FS)", "    x[10] = np.nan\n    dc,rms,peak,amp = features(x,FS)"])).toEqual(["gap"]);
    }, 180_000);
  });
});
