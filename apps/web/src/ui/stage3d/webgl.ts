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
