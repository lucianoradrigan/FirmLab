import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import type { Part, ProjectState } from "../integration";
import { checkWiring, severityOf } from "../project-wiring";
import { connectPart, pinChoices, uartRole, uartWires } from "./autowire";
import { busPins, linkWires } from "./buses";
import { fixOf } from "./fixes";

const one = (board: string): ProjectState => ({ boards: [board], links: [], increments: [], parts: [] });
/** Add a part and connect it, as «Agregar y conectar» does. */
function add(p: ProjectState, id: string, module: string, board = p.boards[0] ?? ""): ProjectState {
  const part: Part = { id, module, board, pins: {} };
  const c = connectPart(p, catalog, part);
  return { ...p, parts: [...(p.parts ?? []), { ...part, pins: c.pins, ...(c.address !== undefined ? { address: c.address } : {}) }] };
}
const all = (p: ProjectState) => checkWiring(p, catalog, { uartRole: (b, pin) => uartRole(catalog, b, pin) });
const errors = (p: ProjectState) => all(p).filter((w) => severityOf(w) === "error");
/** Apply every fix FirmLab has, as the student would by clicking them. */
function fixAll(p: ProjectState): ProjectState {
  let s = p;
  for (let round = 0; round < 10; round++) {
    const w = all(s).find((x) => fixOf(s, catalog, x));
    if (!w) return s;
    s = fixOf(s, catalog, w) ?? s;
  }
  return s;
}

describe("the board's buses (Etapa 26.2)", () => {
  it("knows each board's documented bus pins", () => {
    const esp = catalog.board("esp32-s3-devkitc1");
    const pi = catalog.board("raspberry-pi-5");
    const nucleo = catalog.board("nucleo-g474re");
    if (!esp || !pi || !nucleo) throw new Error("boards");
    expect(busPins(esp, catalog).i2c).toEqual({ sda: "8", scl: "9" });
    expect(busPins(pi, catalog).spi).toEqual({ mosi: "GPIO10", miso: "GPIO9", sck: "GPIO11", cs: ["GPIO8", "GPIO7"] });
    expect(busPins(nucleo, catalog).i2c).toEqual({ sda: "PB9", scl: "PB8" });
  });
});

describe("connecting a part in one click (Etapa 26.2)", () => {
  for (const board of ["esp32-s3-devkitc1", "raspberry-pi-5", "nucleo-g474re"]) {
    it(`wires the reference task on ${board}: a BME688, an SPI display and an HC-SR04, with no error left`, () => {
      let p = add(add(add(one(board), "bme", "bme688"), "tft", "st7789"), "sonar", "hc-sr04");
      const b = catalog.board(board);
      if (!b) throw new Error("board");
      const bus = busPins(b, catalog);
      expect(p.parts?.[0]?.pins).toEqual({ SDA: bus.i2c?.sda, SCL: bus.i2c?.scl });
      expect(p.parts?.[1]?.pins["SDA"]).toBe(bus.spi?.mosi);
      expect(p.parts?.[1]?.pins["SCL"]).toBe(bus.spi?.sck);
      // Distinct pins for everything that is not a shared bus line.
      const own = (p.parts ?? []).flatMap((x) => Object.entries(x.pins).filter(([s]) => !["SDA", "SCL"].includes(s) || x.module === "hc-sr04").map(([, v]) => v));
      expect(new Set(own).size).toBe(own.length);
      // The only thing left is the HC-SR04's 5 V echo on a 3.3 V pin: one click.
      if (b.logicVolts !== undefined && b.logicVolts < 5) {
        expect(errors(p).map((w) => w.kind)).toEqual(["overVoltage"]);
        p = fixAll(p);
      }
      expect(errors(p)).toEqual([]);
    });
  }

  it("shares SPI's MOSI, MISO and SCK between two parts, each with its own chip select", () => {
    const p = add(add(one("raspberry-pi-5"), "sd", "microsd-spi"), "tft", "st7789");
    const [sd, tft] = p.parts ?? [];
    expect(sd?.pins["CLK"]).toBe(tft?.pins["SCL"]);
    expect(sd?.pins["CS"]).toBe("GPIO8");
    expect(tft?.pins["CS"]).toBe("GPIO7");
    expect(errors(p)).toEqual([]);
  });

  it("gives a second I²C part of the same kind its other address, and says when an address repeats", () => {
    const p = add(add(one("esp32-s3-devkitc1"), "a", "bme688"), "b", "bme688");
    expect(p.parts?.map((x) => x.address)).toEqual([undefined, 0x76]);
    const clash: ProjectState = { ...p, parts: (p.parts ?? []).map((x) => ({ ...x, address: 0x77 })) };
    expect(errors(clash).map((w) => w.kind)).toEqual(["addressClash"]);
    expect(errors(fixAll(clash))).toEqual([]);
  });

  it("offers every pin with its reason: the bus's own, the shared, the taken, the ones to avoid", () => {
    const p = add(one("esp32-s3-devkitc1"), "bme", "bme688");
    const sda = pinChoices(p, catalog, "esp32-s3-devkitc1", "new", "i2c-sda");
    expect(sda[0]).toEqual({ pin: "8", level: "best", reason: { kind: "shared", with: ["bme"] } });
    const gpio = pinChoices(p, catalog, "esp32-s3-devkitc1", "new", "gpio-out");
    expect(gpio.find((c) => c.pin === "8")?.reason.kind).toBe("taken");
    expect(gpio.find((c) => c.pin === "0")?.level).toBe("avoid");
    expect(gpio[0]?.level).toBe("ok");
    expect(["8", "9", "10", "11", "12", "13"]).not.toContain(gpio[0]?.pin);
  });

  it("never offers the IM-V2's reserved pins as a first choice", () => {
    const p = add(add(one("im-v2"), "led", "led"), "btn", "button");
    for (const part of p.parts ?? []) for (const pin of Object.values(part.pins)) expect(["GPIO42", "GPIO2", "GPIO43", "GPIO44", "GPIO0"]).not.toContain(pin);
    expect(errors(p)).toEqual([]);
  });

  it("puts back the pull-ups the student took out, in one click", () => {
    const p = { ...add(one("esp32-s3-devkitc1"), "bme", "bme688"), pullups: { "esp32-s3-devkitc1": false } };
    const w = checkWiring(p, catalog, { hasPullups: (b) => p.pullups[b as "esp32-s3-devkitc1"] !== false });
    expect(w.map((x) => x.kind)).toContain("i2cNoPullups");
    const i2c = w.find((x) => x.kind === "i2cNoPullups");
    expect(i2c && fixOf(p, catalog, i2c)?.pullups).toEqual({});
  });
});

describe("between boards (Etapa 26.2)", () => {
  it("crosses a UART: each TX to the other's RX, never TX to TX, and fixes a straight one", () => {
    expect(uartWires(catalog, "esp32-s3-devkitc1", "raspberry-pi-5")).toEqual([
      { from: "17", to: "GPIO15" },
      { from: "18", to: "GPIO14" },
    ]);
    const straight: ProjectState = {
      boards: ["esp32-s3-devkitc1", "raspberry-pi-5"],
      increments: [],
      links: [{ from: "esp32-s3-devkitc1", to: "raspberry-pi-5", bus: "uart", wires: [{ from: "17", to: "GPIO14" }, { from: "18", to: "GPIO15" }] }],
    };
    expect(errors(straight).map((w) => w.kind)).toEqual(["uartSame", "uartSame"]);
    expect(errors(fixAll(straight))).toEqual([]);
    expect(fixAll(straight).links[0]?.wires).toEqual(uartWires(catalog, "esp32-s3-devkitc1", "raspberry-pi-5"));
  });

  it("wires I²C and SPI straight between boards, and nothing for a radio", () => {
    expect(linkWires(catalog, "raspberry-pi-5", "esp32-s3-devkitc1", "i2c")).toEqual([
      { from: "GPIO2", to: "8" },
      { from: "GPIO3", to: "9" },
    ]);
    expect(linkWires(catalog, "raspberry-pi-5", "esp32-s3-devkitc1", "spi")).toHaveLength(4);
    expect(linkWires(catalog, "raspberry-pi-5", "esp32-s3-devkitc1", "ble")).toEqual([]);
  });
});

describe("the STM32's pin functions (Etapa 26.2)", () => {
  it("reads I2C1_SDA and SPI1_MOSI as I²C and SPI, so the NUCLEO's bus pins are not «to verify»", () => {
    const p = add(add(one("nucleo-g474re"), "bme", "bme688"), "sd", "microsd-spi");
    expect(all(p).filter((w) => w.kind === "unsure")).toEqual([]);
  });
});

describe("pins that are never an I/O (Etapa 26.3)", () => {
  it("puts a sensor on the IM-V2's own I²C (GPIO42/GPIO2), not on a free GPIO", () => {
    const p = add(one("im-v2"), "bme", "bme688");
    expect(p.parts?.[0]?.pins).toEqual({ SDA: "GPIO42", SCL: "GPIO2" });
  });
  it("never connects a part to the Uno's NC, IOREF, AREF or VIN", () => {
    const p = add(add(one("arduino-uno-r3"), "led", "led"), "btn", "button");
    for (const part of p.parts ?? []) for (const pin of Object.values(part.pins)) expect(["NC", "IOREF", "AREF", "VIN"]).not.toContain(pin);
  });
});

describe("a part on the bus of a link (Etapa 26.3)", () => {
  it("puts a sensor on the Pi's I²C that already goes to an ESP32, sharing SDA and SCL, with no error", () => {
    const base: ProjectState = {
      boards: ["raspberry-pi-5", "esp32-s3-devkitc1"],
      increments: [],
      links: [{ from: "raspberry-pi-5", to: "esp32-s3-devkitc1", bus: "i2c", wires: linkWires(catalog, "raspberry-pi-5", "esp32-s3-devkitc1", "i2c") }],
      parts: [],
    };
    const p = add(base, "bme", "bme688", "raspberry-pi-5");
    expect(p.parts?.[0]?.pins).toEqual({ SDA: "GPIO2", SCL: "GPIO3" });
    expect(errors(p)).toEqual([]);
  });
});
