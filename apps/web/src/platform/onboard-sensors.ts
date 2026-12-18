// The sensors soldered on each board, as its kit lists them (packs/boards/<id>/board.json,
// `onboard` of kind "sensor"; docs/board-kit.md). A board pack in the older format lists none.
import { OnboardSchema } from "@firmlab/pack-schema/kit";
import * as z from "zod/mini";
import type { OnboardLed } from "@/domain/project-wiring";
import type { OnboardSensor } from "@/features/chip/logic/sensor-sheets";

const PACKS = import.meta.glob<unknown>(["../../../../packs/boards/*/board.json", "!../../../../packs/boards/_*/board.json"], {
  eager: true,
  import: "default",
});

const Kit = z.object({ id: z.string(), onboard: z.optional(z.array(OnboardSchema)) });

function load(packs: Readonly<Record<string, unknown>>): ReadonlyMap<string, readonly OnboardSensor[]> {
  const out = new Map<string, readonly OnboardSensor[]>();
  for (const json of Object.values(packs)) {
    const kit = Kit.safeParse(json);
    if (!kit.success || !kit.data.onboard) continue;
    const sensors: OnboardSensor[] = [];
    for (const part of kit.data.onboard)
      if (part.kind === "sensor") sensors.push({ name: part.name, bus: part.bus, address: part.address });
    out.set(kit.data.id, sensors);
  }
  return out;
}

const ONBOARD = load(PACKS);

/** The sensors on a board ([] when its pack lists none). */
export const onboardSensors = (boardId: string): readonly OnboardSensor[] => ONBOARD.get(boardId) ?? [];

/** Etapa 21.5: the board's own LEDs, but an addressable one (one pin, many colours). */
export function loadOnboardLeds(packs: Readonly<Record<string, unknown>>): ReadonlyMap<string, readonly OnboardLed[]> {
  const out = new Map<string, readonly OnboardLed[]>();
  for (const json of Object.values(packs)) {
    const kit = Kit.safeParse(json);
    if (!kit.success || !kit.data.onboard) continue;
    const leds: OnboardLed[] = [];
    for (const part of kit.data.onboard)
      if (part.kind === "led" && !part.protocol)
        leds.push({ label: part.label ?? part.pin, pin: part.pin, activeLow: part.active === "low", ...(part.color ? { color: part.color } : {}) });
    out.set(kit.data.id, leds);
  }
  return out;
}

const LEDS = loadOnboardLeds(PACKS);

/** The LEDs on a board ([] when its pack lists none). */
export const onboardLeds = (boardId: string): readonly OnboardLed[] => LEDS.get(boardId) ?? [];
