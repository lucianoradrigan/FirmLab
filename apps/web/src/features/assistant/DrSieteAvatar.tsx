import { useEffect, useState } from "react";
import face from "@/assets/assistant/dr-siete-face.webp";
import styles from "./avatar.module.css";

export type AvatarState = "idle" | "thinking" | "talking" | "offline";

// The full drawing (250 KB gzipped) loads only when the chat opens; the button uses the small face.
let drawing: Promise<string> | null = null;
const loadDrawing = () =>
  (drawing ??= import("@/assets/assistant/dr-siete.svg?raw").then((m) =>
    // Decorative here: the panel's heading says who is talking.
    m.default.replace(/\srole="img"/, "").replace(/\saria-label="[^"]*"/, ' aria-hidden="true" focusable="false"'),
  ));

/**
 * PhD Radrigan, animated by state with CSS on the drawing's own groups (#mouth, #eyes, #arm-right,
 * #body): idle breathes and blinks, thinking taps a finger, talking moves the mouth. With reduced
 * motion nothing moves; the panel's status line says the same in words.
 */
export function DrSieteAvatar({ state, size }: { readonly state: AvatarState; readonly size: number }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadDrawing().then((text) => {
      if (live) setSvg(text);
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <span className={styles.avatar} data-state={state} style={{ inlineSize: size, blockSize: size }}>
      {svg ? (
        // A file of this repository, inlined so CSS can animate its groups; never user content.
        <span className={styles.drawing} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <img className={styles.face} src={face} alt="" />
      )}
    </span>
  );
}

export const drSieteFace = face;
