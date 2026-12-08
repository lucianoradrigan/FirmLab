import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { initI18n } from "@/i18n/i18n";
import { TutorialVideo } from "./TutorialVideo";

const manifest = {
  videos: [
    {
      id: "drc-walkthrough",
      mp4: "drc-walkthrough.mp4",
      webm: "drc-walkthrough.webm",
      poster: "drc-walkthrough.jpg",
      seconds: 25.6,
      captions: { en: "drc-walkthrough.en.vtt", es: "drc-walkthrough.es.vtt" },
    },
  ],
};

const show = (id: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TutorialVideo id={id} />
    </QueryClientProvider>,
  );

describe("TutorialVideo", () => {
  beforeAll(async () => {
    await initI18n();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("plays only when asked, with captions in English and Spanish", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(manifest)));
    const { container } = show("drc-walkthrough");
    const video = await waitFor(() => {
      const v = container.querySelector("video");
      if (!v) throw new Error("no video yet");
      return v;
    });
    expect(video.autoplay).toBe(false);
    expect([...video.querySelectorAll("source")].map((s) => s.getAttribute("type"))).toEqual(["video/webm", "video/mp4"]);
    const tracks = [...video.querySelectorAll("track")];
    expect(tracks.map((t) => [t.srclang, t.kind, t.default])).toEqual([
      ["en", "captions", true],
      ["es", "captions", false],
    ]);
    expect(container.textContent).toMatch(/26 s, no sound/);
  });

  it("shows nothing when the build has no videos", async () => {
    const fetch = vi.fn(async () => new Response("not found", { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    const { container } = show("drc-walkthrough");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.querySelector("video")).toBeNull();
  });
});
