import { createPersistentStore, useStore } from "./storage";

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
