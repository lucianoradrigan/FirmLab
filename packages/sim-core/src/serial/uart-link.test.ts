import { describe, expect, it } from "vitest";
import { LINK_QUEUE, UartLink, type UartLinkBoard } from "./uart-link.ts";
import { EIGHT_N_ONE, type UartFormat } from "./uart-line.ts";

function board(format: UartFormat | null) {
  const got: number[] = [];
  const self = { at: 0, got, format: () => format, now: () => self.at, receive: (b: readonly number[]) => void got.push(...b), oversampling: 16 as const };
  return self satisfies UartLinkBoard & { at: number; got: number[] };
}
const bytes = (s: string) => [...new TextEncoder().encode(s)];

describe("a UART between two boards", () => {
  it("carries both ways, an Uno's 117 647 against an exact 115 200", () => {
    const link = new UartLink();
    const uno = board(EIGHT_N_ONE(117_647));
    const pi = board(EIGHT_N_ONE(115_200));
    link.attach("a", uno);
    link.attach("b", pi);
    for (let i = 0; i < 100; i++) {
      link.send("a", bytes(`ping ${i}\n`));
      link.send("b", bytes(`pong ${i}\n`));
      uno.at += 10;
      pi.at += 12;
    }
    expect(String.fromCharCode(...pi.got)).toBe(Array.from({ length: 100 }, (_, i) => `ping ${i}\n`).join(""));
    expect(String.fromCharCode(...uno.got)).toBe(Array.from({ length: 100 }, (_, i) => `pong ${i}\n`).join(""));
    expect(link.state()).toMatchObject({ a: { sent: 790, received: 790, lost: 0 }, b: { sent: 790, received: 790, lost: 0 }, skewMs: -200 });
  });

  it("two speeds give the errors of the line", () => {
    const link = new UartLink();
    const slow = board(EIGHT_N_ONE(9600));
    const fast = board(EIGHT_N_ONE(115_200));
    link.attach("a", slow);
    link.attach("b", fast);
    link.send("a", bytes("Hola"));
    expect(link.state().a.errors.framing).toBeGreaterThan(0);
    expect(fast.got).not.toEqual(bytes("Hola"));
  });

  it("with nobody listening, what is sent is lost and counted; the queue has an end", () => {
    const link = new UartLink();
    const a = board(EIGHT_N_ONE(9600));
    link.attach("a", a);
    link.send("a", bytes("hola"));
    link.attach("b", board(null));
    link.send("a", bytes("hola"));
    expect(link.state()).toMatchObject({ a: { sent: 8, received: 0, lost: 8 }, skewMs: 0 });
    const b = board(EIGHT_N_ONE(9600));
    link.attach("b", b);
    link.send("a", new Array<number>(LINK_QUEUE).fill(65));
    link.send("a", bytes("no cabe"));
    expect(b.got).toHaveLength(LINK_QUEUE);
    expect(link.state().a.lost).toBe(8 + 7);
    b.at += (LINK_QUEUE * 10_000) / 9600 + 1;
    link.send("a", bytes("cabe"));
    expect(b.got).toHaveLength(LINK_QUEUE + 4);
  });
});
