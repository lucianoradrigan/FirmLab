import { queryOptions } from "@tanstack/react-query";
import * as z from "zod/mini";

// The tutorials' generated videos (make tutorial-videos), served beside the app at
// tutorial-videos/: a manifest naming each video's files and caption tracks. A build without them
// has no manifest, and the stepper simply shows no video.

const Video = z.object({
  id: z.string(),
  mp4: z.string(),
  webm: z.string(),
  poster: z.string(),
  seconds: z.number(),
  /** WebVTT caption files, one per language. */
  captions: z.object({ en: z.string(), es: z.string() }),
});
const Manifest = z.object({ videos: z.array(Video) });
export type TutorialVideoFiles = z.infer<typeof Video>;

export const videoUrl = (file: string): string => new URL(`tutorial-videos/${file}`, document.baseURI).href;

export const tutorialVideosQuery = queryOptions({
  queryKey: ["pcb", "tutorial-videos"] as const,
  queryFn: async ({ signal }): Promise<readonly TutorialVideoFiles[]> => {
    try {
      const response = await fetch(videoUrl("manifest.json"), { signal, cache: "no-cache" });
      if (!response.ok || !response.headers.get("content-type")?.includes("json")) return [];
      const parsed = Manifest.safeParse(await response.json());
      return parsed.success ? parsed.data.videos : [];
    } catch {
      return [];
    }
  },
  staleTime: 5 * 60_000,
  retry: false,
});
