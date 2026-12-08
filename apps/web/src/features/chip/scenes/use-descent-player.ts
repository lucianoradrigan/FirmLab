import { useEffect, useState } from "react";
import { DWELL_MS, MOVE_MS, nextLayer } from "./descent-player";

/**
 * The descent's player (Etapa 15.6): the layer shown and whether it plays on by itself. It starts
 * playing the first time half the section is in view (not with reduced motion, nor without
 * IntersectionObserver), walks one layer per MOVE_MS + DWELL_MS and stops on the last. A step
 * chosen by the reader pauses it. Attach `viewRef` to the section.
 */
export function useDescentPlayer(layers: number, autoplay: boolean) {
  const [layer, setLayer] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!playing) return undefined;
    const id = setTimeout(() => {
      const next = nextLayer(layer, layers);
      if (next === null) setPlaying(false);
      else setLayer(next);
    }, MOVE_MS + DWELL_MS);
    return () => clearTimeout(id);
  }, [playing, layer, layers]);

  const viewRef = (el: HTMLElement | null) => {
    if (!el || started || !autoplay || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        setStarted(true);
        setPlaying(true);
      },
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  };

  return {
    layer,
    playing,
    viewRef,
    /** A layer chosen by the reader: go there and stop playing. */
    step(to: number) {
      setStarted(true);
      setPlaying(false);
      setLayer(Math.min(layers - 1, Math.max(0, to)));
    },
    /** Play from here; from the last layer, start again from the board. */
    play() {
      setStarted(true);
      if (layer >= layers - 1) setLayer(0);
      setPlaying(true);
    },
    pause() {
      setPlaying(false);
    },
  };
}
