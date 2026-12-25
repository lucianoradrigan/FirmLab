import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import type { ProjectState } from "../integration";
import { linkWires } from "./buses";
import { uartPlans } from "./uart-links";

const UNO = "arduino-uno-r3";
const PI = "raspberry-pi-5";
type Link = ProjectState["links"][number];
const plan = (link: Partial<Link>, boards = [UNO, PI]) => {
  const [from = "", to = ""] = boards;
  return uartPlans({ boards, links: [{ from, to, bus: "uart", ...link }], increments: [] }, catalog)[0];
};

describe("the UART between a project's boards", () => {
  const crossed = linkWires(catalog, UNO, PI, "uart");

  it("crossed, with the common GND FirmLab joins, both hear each other", () => {
    expect(plan({ wires: crossed })).toMatchObject({ a: UNO, b: PI, portA: "usart0", portB: "serial0", ab: true, ba: true, problem: null });
  });

  it("TX to TX, no GND, one wire and none: each says why it does not work", () => {
    expect(plan({ wires: [{ from: "PD1", to: "GPIO14" }, { from: "PD0", to: "GPIO15" }] })).toMatchObject({ ab: false, ba: false, problem: "straight" });
    expect(plan({ wires: crossed, ground: false })).toMatchObject({ ab: false, ba: false, problem: "noGround" });
    expect(plan({ wires: crossed.slice(0, 1) })).toMatchObject({ ab: true, ba: false, problem: "oneWay" });
    expect(plan({ wires: [] })).toMatchObject({ problem: "noWires" });
  });

  it("the student's own GND wire is a ground", () => {
    const pi = catalog.board(PI)?.headers.flatMap((h) => h.pins).find((p) => p.startsWith("GND"));
    expect(pi).toBeDefined();
    expect(plan({ wires: [...crossed, { from: "GND", to: "GND" }], ground: false })).toMatchObject({ problem: null });
  });

  it("by USB the Uno is the Pi's ttyACM0, with no wires to get wrong", () => {
    expect(plan({ bus: "usb-serial" })).toMatchObject({ portA: "usart0", portB: "usb0", ab: true, ba: true, usb: true, problem: null });
  });

  it("the ESP32-S3 and the NUCLEO are wired by their second port, not the console (C3.2)", () => {
    for (const [board, port] of [["esp32-s3-devkitc1", "uart1"], ["nucleo-g474re", "usart1"]] as const)
      for (const peer of [UNO, PI]) expect(plan({ wires: linkWires(catalog, peer, board, "uart") }, [peer, board]), board).toMatchObject({ portB: port, ab: true, ba: true, problem: null });
  });

  it("a board whose engine has no such port says so", () => {
    expect(plan({ wires: linkWires(catalog, "im-v2", PI, "uart") }, ["im-v2", PI])).toMatchObject({ problem: "noEngine", ab: false });
    // By USB the NUCLEO and the ESP32-S3 talk through the console, which is not wired.
    expect(plan({ bus: "usb-serial" }, ["nucleo-g474re", PI])).toMatchObject({ problem: "noEngine", ab: false });
  });
});
