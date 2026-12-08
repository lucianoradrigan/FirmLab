import { describe, expect, it } from "vitest";
import { hasJspi } from "./jspi";

describe("JSPI detection (Etapa 15.3)", () => {
  it("needs both WebAssembly.Suspending and WebAssembly.promising", () => {
    const fn = () => undefined;
    expect(hasJspi({ Suspending: fn, promising: fn })).toBe(true);
    // Safari: WebAssembly without JSPI.
    expect(hasJspi({})).toBe(false);
    expect(hasJspi({ Suspending: fn })).toBe(false);
    expect(hasJspi({ promising: fn })).toBe(false);
  });
});
