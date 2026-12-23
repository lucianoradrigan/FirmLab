import { describe, expect, it } from "vitest";
import { linkBudget, noiseFloor, packetErrorRate, pathLoss1m, perRef, rangeM, shadowDb } from "./channel.ts";
import { ENVIRONMENTS, environment } from "./environments.ts";
import { loraAirtimeUs, symbolUs } from "./lora.ts";
import { loraProfile, PROFILES } from "./profiles.ts";

const env = (n: number) => ({ id: "test", n, sigmaDb: 0, extraLossDb: 0 });
const lora = (sf: 7 | 9 | 12) => ({ sf, bandwidthHz: 125_000, cr: 5 }) as const;
const ALL = [...Object.values(PROFILES), ...[7, 9, 12].flatMap((sf) => loraProfile(lora(sf as 7)) ?? [])];

describe("the radio channel (plan, 4.6)", () => {
  it("loses 40.10, 40.06 and 31.68 dB in the first metre", () => {
    expect(pathLoss1m(2_412e6)).toBeCloseTo(40.1, 1);
    expect(Math.abs(pathLoss1m(2_412e6) - 40.1)).toBeLessThan(0.01);
    expect(Math.abs(pathLoss1m(2_402e6) - 40.06)).toBeLessThan(0.01);
    expect(Math.abs(pathLoss1m(915e6) - 31.68)).toBeLessThan(0.01);
  });

  it("gives the RSSI of the table, with n = 2 and n = 3", () => {
    const p = { ...PROFILES["wifi-b-1m"], txDbm: 20 };
    const at = (n: number, distanceM: number) => linkBudget(p, env(n), { distanceM, bytes: 100 }).rssiDbm;
    for (const [n, d, want] of [[2, 10, -40.1], [2, 100, -60.1], [3, 10, -50.1], [3, 100, -80.1]] as const) expect(Math.abs(at(n, d) - want)).toBeLessThan(0.01);
    // Closer than 10 cm changes nothing.
    expect(at(2, 0)).toBe(at(2, 0.1));
  });

  it("gives the noise of the band", () => {
    for (const [bw, want] of [[125e3, -123.03], [1e6, -114], [20e6, -100.99]] as const) expect(Math.abs(noiseFloor(bw) - want)).toBeLessThan(0.01);
    const b = linkBudget(PROFILES["ble-1m"], env(2), { distanceM: 10, bytes: 20 });
    expect(b.snrDb).toBeCloseTo(b.rssiDbm - (-114 + 7), 6);
  });

  it("LoRa's time on the air: 41.216, 205.824 and 1482.752 ms", () => {
    for (const [sf, bytes, ms] of [[7, 12, 41.216], [9, 24, 205.824], [12, 24, 1482.752]] as const) expect(Math.abs(loraAirtimeUs(lora(sf), bytes) / 1000 - ms)).toBeLessThan(0.001);
    expect(symbolUs(lora(7))).toBe(1024);
  });

  it("Wi-Fi and ESP-NOW at 1 Mbps carry the 192 µs preamble; BLE coded costs about eight times", () => {
    expect(PROFILES["wifi-b-1m"].airtimeUs(100)).toBe(192 + 8 * 164);
    expect(PROFILES["espnow-1m"].airtimeUs(100)).toBe(192 + 8 * 143);
    expect(PROFILES["wifi-n-mcs7"].airtimeUs(100)).toBeLessThan(80);
    expect(PROFILES["ble-coded-125k"].airtimeUs(20) / PROFILES["ble-1m"].airtimeUs(20)).toBeGreaterThan(7);
  });

  it("at the sensitivity it loses exactly what the data sheet says, and never less further away", () => {
    for (const p of ALL) {
      expect(perRef(p, p.sensitivityDbm), p.id).toBeCloseTo(p.perAtSensitivity, 12);
      expect(packetErrorRate(p, p.sensitivityDbm, p.refBytes), p.id).toBeCloseTo(p.perAtSensitivity, 12);
      expect(packetErrorRate(p, p.sensitivityDbm, 10)).toBeLessThan(packetErrorRate(p, p.sensitivityDbm, 2 * p.refBytes));
      for (const e of ENVIRONMENTS) {
        let last = 0;
        for (let d = 0.1; d < 1e8; d *= 1.2) {
          const { per } = linkBudget(p, e, { distanceM: d, bytes: 60 });
          expect(per).toBeGreaterThanOrEqual(last);
          last = per;
        }
        expect(last).toBeGreaterThan(0.8);
        // Ten dB under the sensitivity nothing gets through, however short.
        expect(packetErrorRate(p, p.sensitivityDbm - 10, 1)).toBeGreaterThan(0.9);
        expect(linkBudget(p, e, { distanceM: rangeM(p, e), bytes: 60 }).marginDb).toBeCloseTo(0, 9);
      }
    }
  });

  it("every profile cites a document for its power, sensitivity and time", () => {
    for (const p of ALL) {
      expect(p.cite.length).toBeGreaterThan(1);
      // What was not opened is a standard, never a number of the radio itself.
      for (const c of p.cite) expect(c.verified || /IEEE|Bluetooth Core|SX1276/.test(c.where), c.where).toBe(true);
    }
    expect(loraProfile({ sf: 12, bandwidthHz: 500_000, cr: 5 })).toBeNull();
  });

  it("the shadowing is the same both ways and until someone moves, and spreads as the place says", () => {
    const walls = environment("walls");
    expect(shadowDb(walls, 1, "a@0,0", "b@5,0")).toBe(shadowDb(walls, 1, "b@5,0", "a@0,0"));
    expect(shadowDb(walls, 1, "a@0,0", "b@5,0")).not.toBe(shadowDb(walls, 1, "a@0,0", "b@6,0"));
    expect(shadowDb(environment("free"), 1, "a", "b")).toBe(0);
    const many = Array.from({ length: 4000 }, (_, i) => shadowDb(walls, i, "a", "b"));
    const mean = many.reduce((s, x) => s + x, 0) / many.length;
    expect(Math.abs(mean)).toBeLessThan(0.4);
    expect(Math.sqrt(many.reduce((s, x) => s + (x - mean) ** 2, 0) / many.length)).toBeCloseTo(walls.sigmaDb, 0);
  });
});
