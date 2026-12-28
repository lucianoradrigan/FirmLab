// Etapa 28.1.3: the demo videos on the front page (Etapa 28.1.9 fills the list). With none, the page
// shows no Videos section at all. The files live in docs/media/videos (made by `make videos`, see
// tools/videos/README.md) and the build bundles them with the app: they play without Internet.

export interface Video {
  readonly id: string;
  /** The MP4 (H.264), relative to the app. */
  readonly src: string;
  /** The still shown before playing (WebP). */
  readonly poster: string;
  /** The captions in the page's language, shown by default (the voice is English). */
  readonly captions: { readonly lang: "es" | "en"; readonly label: string; readonly src: string };
  /** Subtitles in the other languages. */
  readonly tracks: readonly { readonly lang: "es" | "en"; readonly label: string; readonly src: string }[];
  /** The same video on YouTube (its id), played there only when asked: the local copy works offline. */
  readonly youtube?: string;
}

/** The videos in the order the front page shows them. A video whose files are missing is skipped. */
export const VIDEO_IDS = [
  "v1-overview",
  "v2-drivers-and-debugging",
  "v3-multi-board-systems",
  "v4-stm32-renode-and-pi",
  "v5-pcb-design",
  "v6-code-and-ai-tutor",
] as const;

/** The videos as published on the author's YouTube channel (Etapa 28.2); one not there yet plays from the app. */
export const YOUTUBE: Readonly<Partial<Record<(typeof VIDEO_IDS)[number], string>>> = {
  "v1-overview": "4A8XWqyfLZo",
  "v2-drivers-and-debugging": "kYAytp7u3a4",
  "v3-multi-board-systems": "IbUZaUjzSvo",
  "v4-stm32-renode-and-pi": "Fk1KkXbeqOg",
  "v5-pcb-design": "RFNqUp7N4Z4",
  "v6-code-and-ai-tutor": "IUNs6exwZZM",
};

/** Where a YouTube video is watched, and where it is embedded (no cookies until it plays). */
export const youtubeWatch = (id: string): string => `https://www.youtube.com/watch?v=${id}`;
export const youtubeEmbed = (id: string, lang: string): string =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&cc_load_policy=1&cc_lang_pref=${lang === "en" ? "en" : "es"}&hl=${lang === "en" ? "en" : "es"}`;

// The MP4s carry the narrating voice (English); the captions are apart, in English and Spanish.
const FILES = import.meta.glob<string>(
  "../../../../docs/media/videos/*.{mp4,webp,vtt}",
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
    const youtube = YOUTUBE[id];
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
      ...(youtube ? { youtube } : {}),
    });
  }
  return out;
}
