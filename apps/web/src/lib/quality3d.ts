import { createPersistentStore, type PersistentStore, useStore } from "./storage";

// Etapa 19.5: how the 3D viewer lights a board's model file. "high" is the studio light (a room
// environment and neutral tone mapping: metals reflect something), "basic" the flat light every
// stage has. "auto" picks high unless the machine draws WebGL in software (SwiftShader, llvmpipe…)
// or is a low-resource device, and the viewer drops to basic for the rest of the session if it
// keeps drawing under 24 frames a second. Saved with the other preferences ("firmlab-" key, so the
// progress file carries it).
export const QUALITY_CHOICES = ["auto", "high", "basic"] as const;
export type QualityChoice = (typeof QUALITY_CHOICES)[number];
export type ModelLight = "high" | "basic";

const store = createPersistentStore<QualityChoice>("firmlab-quality-3d", "auto");

/** The saved choice; anything unknown (a hand-edited progress file) counts as "auto". */
export const qualityChoice = (): QualityChoice => {
  const v = store.get();
  return (QUALITY_CHOICES as readonly string[]).includes(v) ? v : "auto";
};
export const qualityStore = store;
export const useQualityChoice = (): QualityChoice => {
  const v = useStore(store);
  return (QUALITY_CHOICES as readonly string[]).includes(v) ? v : "auto";
};

/** What the viewer knows about the machine. Each field may be missing (browsers hide them). */
export interface DeviceInfo {
  /** WebGL's unmasked renderer (WEBGL_debug_renderer_info), or null when the browser hides it. */
  readonly renderer: string | null;
  /** navigator.deviceMemory, in GB (Chromium only). */
  readonly memoryGb?: number;
  /** navigator.hardwareConcurrency. */
  readonly cores?: number;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render driver/i;

/** True when WebGL is drawn by the CPU: no GPU to spend on the studio light. */
export const isSoftwareRenderer = (renderer: string | null): boolean => renderer !== null && SOFTWARE.test(renderer);

/** Very little memory or very few cores: a school netbook, an old phone. */
export const isLowEnd = (d: DeviceInfo): boolean =>
  (d.memoryGb !== undefined && d.memoryGb <= 2) || (d.cores !== undefined && d.cores <= 2);

/** The light to use for a model file, given the choice, the machine and this session's history. */
export function chooseLight(choice: QualityChoice, device: DeviceInfo, downgraded: boolean): ModelLight {
  if (choice !== "auto") return choice;
  if (downgraded || isSoftwareRenderer(device.renderer) || isLowEnd(device)) return "basic";
  return "high";
}

// Once the viewer has dropped to basic for being slow, it stays there until the page reloads:
// going back up would flicker between the two.
let slow = false;
export const sessionLight = {
  downgraded: (): boolean => slow,
  downgrade(): void {
    slow = true;
  },
  /** For tests. */
  reset(): void {
    slow = false;
  },
};

// Etapa 21.6: the last level of "auto", «mínima». If even the basic light keeps drawing under
// STILL_FPS frames a second for STILL_FOR_MS (a software renderer on a weak machine draws the
// IM-V2 at 5–8), the explorer shows a still picture of the board instead (its gallery render) with
// the parts' points on top, in 2D. For this session only, like the basic light. A button goes back
// to 3D, and then the viewer does not fall again.
export const STILL_FPS = 5;
export const STILL_FOR_MS = 5000;
export type StillState = "3d" | "still" | "chosen-3d";

/** A store kept in memory for this page (not saved): the still picture is for this session. */
function sessionStore<T>(initial: T): PersistentStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      value = typeof next === "function" ? (next as (prev: T) => T)(value) : next;
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const still = sessionStore<StillState>("3d");
export const stillView = {
  store: still,
  state: (): StillState => still.get(),
  /** The basic light was still too slow: show the still picture (once per session). */
  fall(): void {
    if (still.get() === "3d") still.set("still");
  },
  /** The student asked for 3D again: keep it for the rest of the session. */
  back(): void {
    still.set("chosen-3d");
  },
  /** For tests. */
  reset(): void {
    still.set("3d");
  },
};
export const useStillView = (): StillState => useStore(still);

/** Whether a slow stage may still fall to the still picture: automatic quality, and not sent back. */
export const mayFallToStill = (choice: QualityChoice): boolean => choice === "auto" && still.get() === "3d";
