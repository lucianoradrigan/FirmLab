import { useEffect, useRef, useState } from "react";
import template from "@/assets/assistant/phd-radrigan.svg?raw";
import armLeft from "@/assets/assistant/phd-radrigan-arm-left.webp";
import armRight from "@/assets/assistant/phd-radrigan-arm-right.webp";
import body from "@/assets/assistant/phd-radrigan-body.webp";
import bust from "@/assets/assistant/phd-radrigan-bust.webp";
import type { AvatarState } from "./avatar-state";
import styles from "./avatar.module.css";

export type { AvatarState } from "./avatar-state";

/** The layers, by the file name tools/avatar writes into the drawing. Separate files: the browser caches each one. */
const LAYERS: Readonly<Record<string, string>> = {
  "phd-radrigan-body.webp": body,
  "phd-radrigan-arm-left.webp": armLeft,
  "phd-radrigan-arm-right.webp": armRight,
};

/** What each framing shows, in drawing units: everything, or the head, shoulders and waving hand. */
const VIEW = { full: [-24, -24, 1360, 1247], bust: [-24, -24, 1360, 1000] } as const;
export type AvatarFraming = keyof typeof VIEW;

const drawings = new Map<AvatarFraming, string>();
/** The drawing for a framing, with the layers' real URLs. Decorative: the text beside it says who he is. */
function drawing(framing: AvatarFraming): string {
  const cached = drawings.get(framing);
  if (cached) return cached;
  const svg = template
    .replace(/href="(phd-radrigan-[a-z-]+\.webp)"/g, (whole, file: string) => {
      const url = LAYERS[file];
      return url ? `href="${url}"` : whole;
    })
    .replace(/viewBox="[^"]*"/, `viewBox="${VIEW[framing].join(" ")}"`)
    .replace("<svg ", '<svg aria-hidden="true" focusable="false" ');
  drawings.set(framing, svg);
  return svg;
}

// The layers (about 220 KB) load once; until they are decoded the bust's still picture (10 KB)
// stands in, so a half-loaded drawing never shows.
let layers: Promise<void> | null = null;
const loadLayers = () =>
  (layers ??= Promise.all(
    Object.values(LAYERS).map((src) => {
      const img = new Image();
      img.src = src;
      return typeof img.decode === "function" ? img.decode().catch(() => undefined) : undefined;
    }),
  ).then(() => undefined));

/**
 * PhD Radrigan, the owner's drawing in layers (Etapa 14.1), animated by state with CSS on its
 * groups: #avatar (all of him), #arm-left (the waving hand), #arm-right (the hand on the chest),
 * #blink and #mouth-open. Only transform and opacity move. With reduced motion nothing moves:
 * each state keeps its pose and the text beside it says the same in words. Off screen or in a
 * hidden tab, it stops. No circle: the drawing's own cyan outline sets him off the page.
 */
export function DrSieteAvatar({
  state,
  size,
  framing = "bust",
}: {
  readonly state: AvatarState;
  /** Width in px. */
  readonly size: number;
  readonly framing?: AvatarFraming;
}) {
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let live = true;
    void loadLayers().then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? true));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const update = () => setTabVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  const [, , w, h] = VIEW[framing];
  return (
    <span
      ref={box}
      className={styles.avatar}
      data-state={state}
      data-framing={framing}
      data-paused={!inView || !tabVisible || undefined}
      style={{ inlineSize: size, blockSize: Math.round((size * h) / w) }}
    >
      {ready ? (
        // A file of this repository, inlined so CSS can animate its groups; never user content.
        // A one-shot state replays from its start whenever it comes back: its selector stops
        // matching in between, which restarts the CSS animation.
        <span className={styles.drawing} dangerouslySetInnerHTML={{ __html: drawing(framing) }} />
      ) : framing === "bust" ? (
        <img className={styles.still} src={bust} alt="" />
      ) : null}
    </span>
  );
}

/** The bust as one still picture (10 KB), for places that show him without moving (chat answers). */
export const radriganBust = bust;
