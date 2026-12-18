import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type SensorTiming, SensorTimingSchema, timingVerdict } from "@firmlab/pack-schema/sensor-fidelity";
import { Bme688, Bmi270, Bmm350, I2cBus, type RegisterDevice, SimClock, timingContext } from "@firmlab/sim-core/sensors";
import { ESP_IDF_I2C_DRIVER_US } from "@firmlab/sim-core/wasm";
import { describe, expect, it } from "vitest";

// Etapa 18.4: how close the simulated times are to the ones measured on the IM-V2 (decision D2: a
// step is "bueno" within ±10 % of the measured median, "aceptable" within ±25 %). Each step is
// driven in the simulation with the bench's transactions at 400 kHz, and the moment it ends is
// found by looking at the model every 5 µs (a register as the firmware would read it, or whether
// the chip ACKs its address): a poll over the bus would add its own ~0.1–0.2 ms, which the bench's
// medians already include once. The table (docs/fidelidad.md) comes from this test.

const packs = resolve(__dirname, "../../../../../packs/components");
const timing = (sensor: string): SensorTiming =>
  SensorTimingSchema.parse(JSON.parse(readFileSync(resolve(packs, sensor, "timing/chip-a.json"), "utf8")));

function rig(device: RegisterDevice) {
  const clock = new SimClock();
  const bus = new I2cBus({ timing: timingContext({ mode: "real", clock }), hz: 400_000 });
  bus.attach(device);
  const a = device.address;
  const dummies = device instanceof Bmm350 ? 2 : 0;
  const write = (reg: number, ...data: number[]) => {
    const ack = bus.connect(a, true);
    if (ack) for (const b of [reg, ...data]) bus.write(b);
    bus.stop();
    return ack;
  };
  const read = (reg: number, n = 1): number[] | null => {
    if (!bus.connect(a, true)) return (bus.stop(), null);
    bus.write(reg);
    if (!bus.connect(a, false)) return (bus.stop(), null);
    const out = Array.from({ length: n + dummies }, () => bus.read()).slice(dummies);
    bus.stop();
    return out;
  };
  const ms = () => clock.now() / 1000;
  /** A register as the firmware would read it now, without bus time. */
  const peek = (reg: number) => device.peek(reg);
  /** Whether the chip ACKs its address now (an address-only probe, as i2cdetect does). */
  const acks = () => {
    const ack = bus.connect(a, true);
    bus.stop();
    return ack;
  };
  /** Simulated ms from now until `done`, looking every 5 µs. */
  const until = (done: () => boolean, limit = 1000) => {
    const t0 = ms();
    for (;;) {
      const attempt = ms();
      if (done()) return attempt - t0;
      if (attempt - t0 > limit) return Number.POSITIVE_INFINITY;
      clock.advance(5);
    }
  };
  /** Etapa 21.5: the ESP-IDF driver's own time for one transaction, as the WebAssembly engine charges it. */
  const driver = () => clock.advance(ESP_IDF_I2C_DRIVER_US);
  return { write, read, peek, acks, ms, until, driver };
}

const bmi270File = (): number[] => {
  const header = readFileSync(resolve(__dirname, "../../../../../packs/blocks/bmi270/include/bmi270_config_file.h"), "utf8");
  const body = header.slice(header.indexOf("bmi270_config_file["));
  return [...body.slice(body.indexOf("{") + 1, body.indexOf("};")).matchAll(/0x([0-9a-fA-F]{2})/g)].map((m) => parseInt(m[1] ?? "0", 16));
};

/** Each measured step, simulated. */
function simulate(): Record<"bme688" | "bmi270" | "bmm350", Record<string, number>> {
  const out: Record<"bme688" | "bmi270" | "bmm350", Record<string, number>> = { bme688: {}, bmi270: {}, bmm350: {} };

  // BME688 (0x76): the reset until CHIP_ID reads 0x61; forced measurements until new_data.
  {
    const r = rig(new Bme688(0x76));
    r.write(0xe0, 0xb6);
    out.bme688.reset_a_respuesta = r.until(() => r.peek(0xd0) === 0x61);
    r.write(0x72, 0x01); // os_h ×1
    const forced = () => {
      r.write(0x74, (2 << 5) | (3 << 2) | 0x01); // os_t ×2, os_p ×4, forced
      return r.until(() => (r.peek(0x1d) & 0x80) !== 0);
    };
    out.bme688.medicion_forzada_sin_calentador = forced();
    r.write(0x64, 0x59); // 25 × 4 = 100 ms
    r.write(0x71, 0x20);
    out.bme688.medicion_forzada_con_calentador = forced();
  }

  // BMI270 (0x68): the reset until it ACKs; the upload as the driver does it (64-byte chunks, each
  // after its INIT_ADDR); INIT_CTRL until init_ok; the sensors' first data and the drdy period.
  {
    const r = rig(new Bmi270(0x68));
    r.write(0x7e, 0xb6);
    out.bmi270.reset_a_respuesta = r.until(r.acks);
    r.write(0x7c, 0x00);
    r.write(0x59, 0x00);
    const file = bmi270File();
    const t0 = r.ms();
    for (let i = 0; i < file.length; i += 64) {
      r.driver();
      r.write(0x5b, (i / 2) & 0x0f, (i / 2) >> 4);
      r.driver();
      r.write(0x5e, ...file.slice(i, i + 64));
    }
    out.bmi270.subida_config = r.ms() - t0;
    r.write(0x59, 0x01);
    out.bmi270.init_ok = r.until(() => r.peek(0x21) === 0x01);
    r.write(0x40, 0xa8); // acc 100 Hz
    r.write(0x42, 0xa8); // gyr 100 Hz
    const t1 = r.ms();
    r.write(0x7d, 0x0e);
    let acc = Number.NaN;
    let gyr = Number.NaN;
    r.until(() => {
      const s = r.peek(0x03);
      if (s & 0x80 && Number.isNaN(acc)) acc = r.ms() - t1;
      if (s & 0x40 && Number.isNaN(gyr)) gyr = r.ms() - t1;
      return !Number.isNaN(acc) && !Number.isNaN(gyr);
    });
    out.bmi270.primer_dato_acc = acc;
    out.bmi270.primer_dato_gyr = gyr;
    out.bmi270.primer_giro_distinto_de_0 = gyr;
    r.read(0x0c, 12);
    const marks: number[] = [];
    while (marks.length < 11) {
      r.until(() => (r.peek(0x03) & 0x80) !== 0);
      marks.push(r.ms());
      r.read(0x0c, 12); // reading the data clears drdy
    }
    out.bmi270.periodo_drdy = ((marks.at(-1) ?? 0) - (marks[0] ?? 0)) / 10;
  }

  // BMM350 (0x14): the reset until it ACKs; an OTP word until cmd_done; the PMU's busy time for a
  // bit reset and a flux guide reset; normal mode until drdy, and the period.
  {
    const r = rig(new Bmm350(0x14));
    r.write(0x7e, 0xb6);
    out.bmm350.reset_a_respuesta = r.until(r.acks);
    r.write(0x50, 0x20 | 0x0d);
    out.bmm350.otp_palabra = r.until(() => (r.peek(0x55) & 1) === 1);
    r.write(0x06, 0x07);
    out.bmm350.bit_reset = r.until(() => (r.peek(0x07) & 1) === 0);
    r.write(0x06, 0x05);
    out.bmm350.flux_guide_reset = r.until(() => (r.peek(0x07) & 1) === 0);
    r.write(0x04, 0x04); // 100 Hz
    r.write(0x06, 0x01);
    out.bmm350.normal_a_drdy = r.until(() => (r.peek(0x30) & 0x04) !== 0);
    const marks: number[] = [];
    while (marks.length < 11) {
      r.read(0x31, 12); // the data clears drdy
      r.until(() => (r.peek(0x30) & 0x04) !== 0);
      marks.push(r.ms());
    }
    out.bmm350.periodo_drdy = ((marks.at(-1) ?? 0) - (marks[0] ?? 0)) / 10;
  }
  return out;
}

/**
 * Steps where the model knowingly falls short of "bueno", with the reason. None since Etapa 21.5:
 * the BMI270's upload, 256 back-to-back transactions, charges the ESP32 driver's time between them
 * (ESP_IDF_I2C_DRIVER_US); with the wire alone it was 203 ms against the bench's 228.8 ms. The
 * other steps poll the model, not the bus, so the driver's time does not enter them.
 */
const KNOWN: Readonly<Record<string, "aceptable">> = {};

describe("timing fidelity against the IM-V2 (Etapa 18.4, decision D2)", () => {
  const simulated = simulate();
  const rows = (["bme688", "bmi270", "bmm350"] as const).flatMap((sensor) =>
    timing(sensor).pasos.map((p) => {
      const sim = simulated[sensor][p.id] ?? Number.NaN;
      return { sensor, id: p.id, measured: p.mediana_ms, sim, verdict: timingVerdict(p.mediana_ms, sim) };
    }),
  );

  it("every measured step is simulated", () => {
    for (const r of rows) expect(Number.isFinite(r.sim), `${r.sensor}.${r.id}`).toBe(true);
    expect(rows).toHaveLength(16);
  });

  it("every step is 'bueno' (within ±10 %), except the ones listed with their reason", () => {
    for (const r of rows) expect(r.verdict, `${r.sensor}.${r.id}: ${r.sim.toFixed(3)} ms vs ${r.measured} ms`).toBe(KNOWN[`${r.sensor}.${r.id}`] ?? "bueno");
    if (process.env.FIDELITY_TABLE) {
      const table = rows.map((r) => `| ${r.sensor} | ${r.id} | ${r.measured} | ${r.sim.toFixed(3)} | ${(((r.sim - r.measured) / r.measured) * 100).toFixed(1)} % | ${r.verdict} |`);
      process.stdout.write(`${table.join("\n")}\n`);
    }
  });
});
