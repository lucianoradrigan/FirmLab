// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDED } from "./index";

// C4.3: what R1 and R2 really printed in QEMU (their own firmware, sim-core's RC522), with a mark `<<<x>>>` where
// a command was typed or a card was put (card=0, 1) or taken away (card=-1). The runner cannot build these labs without
// `make esp-labs-deps`, so the recordings stand in for a run.
const session = (id: string) => readFileSync(resolve(__dirname, `recordings/${id.toLowerCase()}.txt`), "utf8").split(/<<<(.*?)>>>\n/);
const ticked = (id: string, text: string) => (GUIDED[id] ?? []).flatMap((s) => (s.check.kind === "serial" && new RegExp(s.check.pattern).test(text) ? [s.id] : []));
/** The steps ticked after each command, only the new ones. */
function progress(id: string) {
  const [boot = "", ...rest] = session(id);
  let text = boot;
  let before = ticked(id, text);
  const out: [string, string[]][] = [["start", before]];
  for (let i = 0; i < rest.length; i += 2) {
    text += rest[i + 1] ?? "";
    const now = ticked(id, text);
    out.push([rest[i] ?? "", now.filter((s) => !before.includes(s))]);
    before = now;
  }
  return out;
}

describe("the first RFID labs, step by step (C4.3)", () => {
  it("R1: each command ticks its own step, and starting the board ticks only the version", () => {
    expect(progress("R1")).toEqual([["start", ["version"]], ["chip", []], ["selftest", ["selftest"]], ["loopback", ["loopback"]], ["spi 8", []], ["loopback", ["faster"]], ["regs", ["regs"]]]);
  });
  it("R2: nothing without a card; the card, its frames, its absence and another one", () => {
    expect(progress("R2")).toEqual([["start", []], ["card=0", ["card", "frames"]], ["card=-1", ["gone"]], ["card=1", ["other"]]]);
  });
  it("the usual mistakes tick nothing: a silent chip, a bad wire, the antenna off, the same card twice", () => {
    expect(ticked("R1", "VersionReg 0x00: no answer\nVersionReg 0xFF: no answer\n")).toEqual([]);
    expect(ticked("R1", "say(): self-test FAILED: 61 of 64 bytes differ (!)\nsay(): FIFO loopback: 12 of 3200 bytes wrong at 8 MHz\n")).toEqual([]);
    const regs = session("R1").join("");
    expect(ticked("R1", regs.replace("83h    10000011", "80h    10000000"))).not.toContain("regs");
    const card = "card F0:1A:27:01 · MIFARE Classic 1K · ATQA 0004 SAK 08\n";
    expect(ticked("R2", card + card)).toEqual(["card"]);
  });
});
