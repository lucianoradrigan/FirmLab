// Etapa 28.1.3: the demo videos on the front page (Parte B fills this list). With none, the page
// shows no Videos section at all. Files are served from the app's own folder: they work offline.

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

export const VIDEOS: readonly Video[] = [];
