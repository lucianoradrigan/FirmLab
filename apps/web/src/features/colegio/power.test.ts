import { describe, expect, it } from "vitest";
import docentesEn from "@/locales/en/docentes.json";
import en from "@/locales/en/colegio.json";
import docentesEs from "@/locales/es/docentes.json";
import es from "@/locales/es/colegio.json";
import { powerTexts } from "./power";

const leaves = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(leaves) : []);

describe("Colegio's power rule (T2b.1)", () => {
  it("no text keeps the old one, which left no way to run a motor", () => {
    const old = /solo con el cable usb|only with the usb cable|only by (the )?usb|no uses baterías|do not use batteries|no batteries|fuentes externas|external suppl/i;
    for (const s of [es, en, docentesEs, docentesEn].flatMap(leaves)) expect(s).not.toMatch(old);
  });

  it("says the holder, its switch and the shared GND, and what is never used, in both languages", () => {
    for (const [d, never] of [
      [es, /litio.*9 V.*cargadores.*enchufes/],
      [en, /lithium.*9 V.*chargers.*sockets/],
    ] as const) {
      expect(d.power.usb).toMatch(/USB/);
      expect(d.power.usb).toMatch(never);
      expect(d.power.motors).toMatch(/3 (pilas )?AA.*4[.,]5 V.*(interruptor|switch)/);
      expect(d.power.ground).toMatch(/GND.*5V.*VIN.*pin/);
    }
  });

  it("the holder is only named where there is a motor", () => {
    expect(powerTexts(["servo", "led"])).toEqual(["usb"]);
    expect(powerTexts(["dc-motor"])).toEqual(["usb", "motors", "ground"]);
  });
});
