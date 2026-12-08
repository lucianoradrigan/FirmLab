// Etapa 15.3: the browser's Pi pauses Python (time.sleep, inputs mid-run) with JavaScript Promise
// Integration, WebAssembly.Suspending and WebAssembly.promising. Chromium and Firefox have it;
// Safari does not yet: there the reader can read and edit the code, not run it.

interface JspiWasm {
  readonly Suspending?: unknown;
  readonly promising?: unknown;
}

/** Whether this browser's WebAssembly has JSPI. */
export function hasJspi(wasm: JspiWasm | undefined = (globalThis as { WebAssembly?: JspiWasm }).WebAssembly): boolean {
  return typeof wasm?.Suspending === "function" && typeof wasm.promising === "function";
}
