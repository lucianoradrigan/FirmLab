import type { KitFile } from "@embedded-ia/pack-schema/kit";

const RASTER = /\.(png|jpe?g)$/i;

/** What the kit checks need to know about a file: its size and, for a photo, its pixels. */
export async function measure(path: string, blob: Blob): Promise<KitFile> {
  if (!RASTER.test(path) || typeof createImageBitmap !== "function") return { size: blob.size };
  try {
    const bitmap = await createImageBitmap(blob);
    const out = { size: blob.size, width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return out;
  } catch {
    // Not a picture the browser can read: 0 px, so the check says it is too small.
    return { size: blob.size, width: 0, height: 0 };
  }
}
