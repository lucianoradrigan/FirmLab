import { useEffect, useRef } from "react";

// Etapa 23.2: a buzzer's tone through WebAudio, only after the student turns the sound on (off by
// default: a page never makes noise by itself). A quiet square wave, as a buzzer sounds.
export function useTone(hz: number | null, enabled: boolean): void {
  const ctx = useRef<AudioContext | null>(null);
  const osc = useRef<OscillatorNode | null>(null);
  useEffect(() => {
    if (!enabled || hz === null || typeof AudioContext === "undefined") {
      osc.current?.stop();
      osc.current = null;
      return;
    }
    ctx.current ??= new AudioContext();
    const audio = ctx.current;
    if (!osc.current) {
      const o = audio.createOscillator();
      const gain = audio.createGain();
      gain.gain.value = 0.04;
      o.type = "square";
      o.connect(gain).connect(audio.destination);
      o.start();
      osc.current = o;
    }
    osc.current.frequency.setValueAtTime(hz, audio.currentTime);
  }, [hz, enabled]);
  useEffect(
    () => () => {
      osc.current?.stop();
      void ctx.current?.close();
    },
    [],
  );
}
