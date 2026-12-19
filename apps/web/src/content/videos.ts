// Etapa 28.1.3: the demo videos on the front page (Etapa 28.1.9 fills the list). With none, the page
// shows no Videos section at all. The files live in docs/media/videos (made by `make videos`, see
// tools/videos/README.md) and the build bundles them with the app: they play without Internet.

export interface Video {
  readonly id: string;
  /** The MP4 (H.264), relative to the app. */
  readonly src: string;
  /** The still shown before playing (WebP). */
  readonly poster: string;
  /** The captions in the page's language, shown by default (the video has no voice: they carry it). */
  readonly captions: { readonly lang: "es" | "en"; readonly label: string; readonly src: string };
  /** Subtitles in the other languages. */
  readonly tracks: readonly { readonly lang: "es" | "en"; readonly label: string; readonly src: string }[];
}

/** The videos in the order the front page shows them. A video whose files are missing is skipped. */
export const VIDEO_IDS = [
  "v1-que-es-firmlab",
  "v2-colegio-primer-circuito",
  "v3-colegio-sensor-servo",
  "v4-colegio-docentes",
  "v5-universidad-lab-guiado",
  "v6-universidad-buses",
  "v7-universidad-qemu-nack",
  "v8-universidad-hoja-de-datos",
] as const;

// Only the plain MP4s: the ones with burned-in captions are for sharing outside the platform.
const FILES = import.meta.glob<string>(
  ["../../../../docs/media/videos/*.{mp4,webp,vtt}", "!../../../../docs/media/videos/*.es-subtitulado.mp4"],
  { eager: true, query: "?url", import: "default" },
);

const file = (name: string): string | undefined => FILES[`../../../../docs/media/videos/${name}`];

const LABELS = { es: "Español", en: "English" } as const;

/** The videos for a page in `lang`: captions in that language by default, the other one to choose. */
export function videosFor(lang: string): readonly Video[] {
  const first: "es" | "en" = lang === "en" ? "en" : "es";
  const other: "es" | "en" = first === "es" ? "en" : "es";
  const out: Video[] = [];
  for (const id of VIDEO_IDS) {
    const src = file(`${id}.mp4`);
    const poster = file(`${id}.webp`);
    const main = file(`${id}.${first}.vtt`);
    const alt = file(`${id}.${other}.vtt`);
    if (!src || !poster || !main) continue;
    out.push({
      id,
      src,
      poster,
      captions: { lang: first, label: LABELS[first], src: main },
      tracks: alt ? [{ lang: other, label: LABELS[other], src: alt }] : [],
    });
  }
  return out;
}
