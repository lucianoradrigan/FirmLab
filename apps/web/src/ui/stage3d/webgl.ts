// Whether this browser can draw WebGL 2 at all (three.js needs it), asked once on a throwaway
// canvas. Asking first lets a stage fall back quietly: three.js itself logs console errors when it
// cannot create a context (Etapa 15.1, "no console errors with and without WebGL").
let known: boolean | null = null;

export function webglAvailable(): boolean {
  if (known !== null) return known;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    known = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    known = false;
  }
  return known;
}

let renderer: string | null | undefined;

/**
 * Etapa 20.6: the GPU's name as WebGL reports it (null when the browser hides it or there is no
 * WebGL), asked once on a throwaway canvas, to choose the quality before building a stage.
 */
export function webglRenderer(): string | null {
  if (renderer !== undefined) return renderer;
  renderer = null;
  if (!webglAvailable()) return renderer;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const name: unknown = gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null;
    renderer = typeof name === "string" ? name : null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    renderer = null;
  }
  return renderer;
}

type Disposable = { dispose(): void };
type Drawn = { geometry?: Disposable; material?: Disposable | readonly Disposable[] };

/**
 * Ends a scene and its renderer. Everything drawn is released from the renderer first, shared or not:
 * three.js hangs a listener for each renderer on every geometry, material and texture, so whatever
 * outlives the scene (a cached model, the toon ramp, three's own lighting table) kept the old
 * renderer, its canvas and the page around it alive (C2.5). What is shared is uploaded again when used.
 *
 * A canvas that left the page gives its WebGL context back now, not when it is collected: a reader
 * going from bench to bench would otherwise reach the browser's context limit (Etapa 15.1). A canvas
 * still on the page (React's development double mount, or a change of quality) keeps it.
 */
export function disposeStage(
  renderer: Disposable & { readonly domElement: { readonly isConnected: boolean }; forceContextLoss(): void; readonly properties?: unknown },
  scene: { traverse(each: (o: object) => void): void },
): void {
  const properties = renderer.properties as { get(m: object): { uniforms?: Record<string, { value: unknown }> } } | undefined;
  const done = new Set<unknown>();
  const free = (x: unknown) => {
    if (done.has(x)) return;
    done.add(x);
    (x as Partial<Disposable> | null)?.dispose?.();
  };
  scene.traverse((o) => {
    const { geometry, material } = o as Drawn;
    free(geometry);
    for (const m of material === undefined ? [] : [material].flat()) {
      if (done.has(m)) continue;
      free(properties?.get(m).uniforms?.["dfgLUT"]?.value);
      for (const value of Object.values(m)) if ((value as { isTexture?: boolean } | null)?.isTexture) free(value);
      free(m);
    }
  });
  renderer.dispose();
  if (!renderer.domElement.isConnected) renderer.forceContextLoss();
}
