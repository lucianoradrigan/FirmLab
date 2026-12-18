// Etapa 19.5: the light for a board's model file, by the 3D quality setting (lib/quality3d.ts).
// Automatic: the studio light on a GPU; the basic one in software or on a weak device; and if
// the viewer keeps drawing under 24 frames a second for 3 s, basic for the rest of the session.
// Etapa 21.6: and if basic stays under 5 frames a second for 5 s, the still picture («mínima»).
import { createLogger } from "@/lib/logger";
import {
  chooseLight,
  type DeviceInfo,
  mayFallToStill,
  type ModelLight,
  qualityChoice,
  STILL_FOR_MS,
  STILL_FPS,
  sessionLight,
  stillView,
} from "@/lib/quality3d";
import { FpsWatch } from "@/ui/stage3d/fps-watch";
import type { Stage3d } from "@/ui/stage3d/stage3d";

const log = createLogger("model-light");

export function device(S: Stage3d): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return { renderer: S.rendererName(), memoryGb: nav.deviceMemory, cores: nav.hardwareConcurrency };
}

/** Etapa 21.6: in basic light, watch for the still picture's threshold (automatic quality only). */
function watchStill(S: Stage3d): void {
  if (!mayFallToStill(qualityChoice())) return;
  S.watchFps(new FpsWatch(STILL_FPS, STILL_FOR_MS), () => {
    stillView.fall();
    log.info("3D quality: still too slow in basic light, a still picture for this session");
  });
}

export function applyModelLight(S: Stage3d): void {
  const choice = qualityChoice();
  const info = device(S);
  const light = chooseLight(choice, info, sessionLight.downgraded());
  log.debug("model light", { choice, light, renderer: info.renderer });
  if (light === "basic") {
    watchStill(S);
    return;
  }
  void S.studioLight();
  if (choice !== "auto") return;
  S.watchFps(new FpsWatch(24, 3000), () => {
    sessionLight.downgrade();
    S.basicLight();
    log.info("3D quality: slow drawing, basic light for this session");
    watchStill(S);
  });
}

/** Etapa 20.7: the light this stage will use, before a model is chosen (basic → the light model). */
export const lightFor = (S: Stage3d): ModelLight => chooseLight(qualityChoice(), device(S), sessionLight.downgraded());

/** The model file to load: the light one in basic quality when the board has it, else the full one. */
export function modelFile(model: { readonly src: string; readonly lite?: string }, light: ModelLight): string {
  return light === "basic" && model.lite ? model.lite : model.src;
}
