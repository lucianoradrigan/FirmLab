import { describe, expect, it } from "vitest";
import { linkBudget, type RadioProfile } from "./channel.ts";
import { type FrameOutcome, type FrameRecord, MAC_RETRIES, Medium, RADIO_QUEUE } from "./medium.ts";
import { loraProfile, PROFILES } from "./profiles.ts";
import { random } from "./random.ts";

const ENV = { id: "test", n: 3, sigmaDb: 0, extraLossDb: 0 };

/** Stations on a line, in metres, and a clock that runs what falls due. */
function world(places: Readonly<Record<string, number>>, seed = 1) {
  let now = 0;
  const due: { at: number; n: number; run: () => void }[] = [];
  let n = 0;
  const rand = random(seed);
  const frames: FrameRecord[] = [];
  const at = (delay: number, run: () => void) => void due.push({ at: now + Math.max(0, delay), n: n++, run });
  const medium = new Medium({
    now: () => now,
    at,
    rand,
    rssi: (a, b, p) => linkBudget(p, ENV, { distanceM: Math.abs((places[a] ?? 0) - (places[b] ?? 0)), bytes: 1 }).rssiDbm,
    onFrame: (f) => frames.push(f),
  });
  const run = (until: number) => {
    for (;;) {
      due.sort((a, b) => a.at - b.at || a.n - b.n);
      const next = due[0];
      if (!next || next.at > until) break;
      due.shift();
      now = next.at;
      next.run();
    }
    now = until;
  };
  return { medium, at, run, frames, now: () => now };
}

function twoSenders(places: Readonly<Record<string, number>>, seed: number, profile: RadioProfile = PROFILES["espnow-1m"], retries?: number) {
  const w = world(places, seed);
  const outcomes: FrameOutcome[] = [];
  for (let i = 0; i < 200; i++)
    for (const from of ["a", "c"])
      w.at(i * 50, () => w.medium.send({ from, to: ["b"], channel: 1, profile, bytes: 150, ...(retries === undefined ? {} : { retries }), done: (o) => outcomes.push(o.get("b") ?? "signal") }));
  w.run(60_000);
  const collided = w.frames.filter((f) => f.outcome === "collision").length;
  return { outcomes, frames: w.frames, rate: collided / w.frames.length };
}

// With n = 3 and 21 dBm, 1 Mbps reaches some 450 m: 300 m is heard, 600 m is not.
const NEAR = { a: 0, b: 20, c: 40 };
const HIDDEN = { a: 0, b: 300, c: 600 };

describe("the shared air", () => {
  it("two stations that hear each other hardly collide; two hidden from each other do", () => {
    const near = twoSenders(NEAR, 1);
    const hidden = twoSenders(HIDDEN, 1);
    // Only when both pick the same slot.
    expect(near.rate).toBeGreaterThan(0);
    expect(near.rate).toBeLessThan(0.1);
    expect(hidden.rate).toBeGreaterThan(0.3);
    // The radio's retries save them all the same, at a cost in frames.
    expect(near.outcomes.every((o) => o === "delivered")).toBe(true);
    expect(hidden.frames.length).toBeGreaterThan(near.frames.length * 1.3);
  });

  it("the same seed gives the same air", () => {
    expect(twoSenders(HIDDEN, 5).frames).toEqual(twoSenders(HIDDEN, 5).frames);
    expect(twoSenders(HIDDEN, 5).frames).not.toEqual(twoSenders(HIDDEN, 6).frames);
  });

  it("capture: next to the receiver a station is read over a far one", () => {
    const { frames } = twoSenders({ a: 290, b: 300, c: 738 }, 3, PROFILES["espnow-1m"], 0);
    expect(frames.filter((f) => f.from === "a").every((f) => f.outcome === "delivered")).toBe(true);
    expect(frames.filter((f) => f.from === "c").some((f) => f.outcome === "collision" || f.outcome === "signal")).toBe(true);
  });

  it("LoRa does not listen: sent together, equal signals are both lost", () => {
    const p = loraProfile({ sf: 7, bandwidthHz: 125_000, cr: 5 });
    if (!p) throw new Error("no profile");
    const { frames } = twoSenders({ a: 0, b: 100, c: 200 }, 1, p, 0);
    expect(frames.length).toBeGreaterThan(10);
    expect(frames.every((f) => f.outcome !== "delivered")).toBe(true);
  });

  it("another channel does not disturb", () => {
    const w = world(HIDDEN);
    for (let i = 0; i < 50; i++) for (const [from, channel] of [["a", 1], ["c", 6]] as const) w.at(i * 50, () => w.medium.send({ from, to: ["b"], channel, profile: PROFILES["espnow-1m"], bytes: 150, done: () => {} }));
    w.run(5000);
    expect(w.frames.some((f) => f.outcome === "collision")).toBe(false);
  });

  it("out of reach it tries 1 + 7 times and gives up for the signal; a broadcast, once", () => {
    const w = world({ a: 0, b: 5000 });
    const retries: number[] = [];
    let result: [FrameOutcome | undefined, number] | null = null;
    w.medium.send({ from: "a", to: ["b"], channel: 1, profile: PROFILES["wifi-b-1m"], bytes: 50, onRetry: (n) => retries.push(n), done: (o, n) => (result = [o.get("b"), n]) });
    w.run(1000);
    expect(result).toEqual(["signal", 1 + MAC_RETRIES]);
    expect(retries).toEqual([2, 3, 4, 5, 6, 7, 8]);
    w.medium.send({ from: "a", to: ["b", "c"], channel: 1, profile: PROFILES["espnow-1m"], bytes: 50, done: () => {} });
    w.run(2000);
    expect(w.frames.filter((f) => f.t >= 1000)).toHaveLength(2);
  });

  it("a radio asked for more than the air takes fills its queue and says so", () => {
    const w = world(NEAR);
    const got: (FrameOutcome | undefined)[] = [];
    for (let i = 0; i < RADIO_QUEUE + 10; i++) w.medium.send({ from: "a", to: ["b"], channel: 1, profile: PROFILES["wifi-b-1m"], bytes: 200, done: (o) => got.push(o.get("b")) });
    w.run(1000);
    expect(got.filter((o) => o === "queue")).toHaveLength(10);
    expect(got.filter((o) => o === "delivered")).toHaveLength(RADIO_QUEUE);
  });
});
