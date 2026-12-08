import { useEffect, useRef, useState } from "react";
import face from "@/assets/assistant/dr-siete-face.webp";
import type { AvatarState } from "./avatar-state";
import styles from "./avatar.module.css";

export type { AvatarState } from "./avatar-state";

// The full drawing (about 220 KB gzipped) loads only when an avatar first shows; until then, and
// in the floating button, the small face stands in.
let drawing: Promise<string> | null = null;
const loadDrawing = () =>
  (drawing ??= import("@/assets/assistant/dr-siete.svg?raw").then((m) =>
    // Decorative here: the text beside it says who is talking.
    m.default.replace(/\srole="img"/, "").replace(/\saria-label="[^"]*"/, ' aria-hidden="true" focusable="false"'),
  ));

/**
 * PhD Radrigan, animated by state with CSS on the drawing's own groups (tools/avatar splits them:
 * #head, #brow-left, #brow-right, #eyes, #eye-right, #mouth, #arm-left, #arm-right, #torso, #body).
 * Only transform and opacity move. With reduced motion nothing moves: each state keeps its pose
 * and the text beside it says the same in words. Off screen or in a hidden tab, it stops.
 */
export function DrSieteAvatar({
  state,
  size,
  framing = "head",
}: {
  readonly state: AvatarState;
  /** Width in px. */
  readonly size: number;
  /** "head": head and shoulders in a circle; "full": the whole drawing, hands included. */
  readonly framing?: "head" | "full";
}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let live = true;
    void loadDrawing().then((text) => {
      if (live) setSvg(text);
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

  return (
    <span
      ref={box}
      className={styles.avatar}
      data-state={state}
      data-framing={framing}
      data-paused={!inView || !tabVisible || undefined}
      style={{ inlineSize: size, blockSize: framing === "full" ? Math.round((size * 1199) / 1312) : size }}
    >
      {svg ? (
        // A file of this repository, inlined so CSS can animate its groups; never user content.
        // A one-shot state replays from its start whenever it comes back: its selector stops
        // matching in between, which restarts the CSS animation.
        <span className={styles.drawing} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <img className={styles.face} src={face} alt="" />
      )}
    </span>
  );
}

export const drSieteFace = face;
