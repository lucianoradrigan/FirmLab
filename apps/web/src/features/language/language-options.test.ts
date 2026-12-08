import { describe, expect, it } from "vitest";
import { languageOptions } from "./language-options";

describe("languageOptions (Etapa 14.5)", () => {
  it("lists English and Spanish only", () => {
    expect(languageOptions("en").map((o) => o.locale)).toEqual(["en", "es"]);
  });

  it("names each language in itself and in the language on screen", () => {
    const es = languageOptions("en").find((o) => o.locale === "es");
    expect(es).toMatchObject({ native: "Español", translated: "Spanish" });
  });

  it("does not repeat a name that is the same both ways", () => {
    const es = languageOptions("es").find((o) => o.locale === "es");
    expect(es?.translated).toBe("");
  });
});
