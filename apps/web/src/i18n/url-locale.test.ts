import { describe, expect, it } from "vitest";
import { localeInUrl, searchWithLocale } from "./url-locale";

describe("localeInUrl", () => {
  it("reads ?lang from the hash route, then from the page URL", () => {
    expect(localeInUrl("https://x.dev/#/lessons/02?variant=a&lang=es")).toBe("es");
    expect(localeInUrl("https://x.dev/?lang=es#/lessons/02")).toBe("es");
    expect(localeInUrl("https://x.dev/?lang=es#/?lang=en")).toBe("en");
  });

  it("ignores missing, unsupported and removed languages (Etapa 14.5)", () => {
    expect(localeInUrl("https://x.dev/#/lessons/02")).toBeUndefined();
    expect(localeInUrl("https://x.dev/#/?lang=pt")).toBeUndefined();
    expect(localeInUrl("https://x.dev/#/?lang=fr")).toBeUndefined();
  });
});

describe("searchWithLocale", () => {
  it("sets the language and keeps the other parameters", () => {
    expect(searchWithLocale("?variant=b&lang=en", "es")).toBe("?variant=b&lang=es");
    expect(searchWithLocale("", "es")).toBe("?lang=es");
  });
});
