import { describe, expect, it } from "vitest";
import { isLocaleChoice, LOCALE_INFO, LOCALES, matchLocale, REMOVED_LOCALES, resolveLocale } from "./locales";

describe("matchLocale (Etapa 14.5: English and Spanish)", () => {
  it("takes Spanish from any Spanish preference, ignoring region and case", () => {
    expect(matchLocale(["pt-BR", "es-MX"])).toBe("es");
    expect(matchLocale(["ES_es"])).toBe("es");
  });

  it("falls back to English for any other language, removed ones included", () => {
    expect(matchLocale([])).toBe("en");
    expect(matchLocale(["fr-CA", "de", "zh-TW", "ja"])).toBe("en");
  });
});

describe("resolveLocale", () => {
  it("follows the browser only for auto", () => {
    expect(resolveLocale("auto", ["es-AR"])).toBe("es");
    expect(resolveLocale("en", ["es-AR"])).toBe("en");
  });
});

describe("LOCALE_INFO", () => {
  it("describes the two locales, both left to right", () => {
    expect(Object.keys(LOCALE_INFO).sort()).toEqual([...LOCALES].sort());
    expect(LOCALES).toEqual(["en", "es"]);
    expect(LOCALES.every((l) => LOCALE_INFO[l].dir === "ltr")).toBe(true);
  });

  it("rejects unknown and removed choices", () => {
    expect(isLocaleChoice("auto")).toBe(true);
    expect(isLocaleChoice("pt")).toBe(false);
    expect(isLocaleChoice("fr")).toBe(false);
    expect(isLocaleChoice(3)).toBe(false);
    expect([...REMOVED_LOCALES].some((l) => isLocaleChoice(l))).toBe(false);
  });
});
