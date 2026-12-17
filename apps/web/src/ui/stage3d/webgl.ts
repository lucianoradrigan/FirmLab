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
