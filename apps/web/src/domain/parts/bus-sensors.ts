import type { ModulePack } from "@firmlab/pack-schema/module";
import { I2C_MODELS, type I2cModelName } from "@firmlab/sim-core/sensors";
import type { Part } from "../integration";
import { addressOf } from "../project-wiring";

/** What each sensor reads until the student moves it. */
const STARTING: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  bme688: { celsius: 22.5, hpa: 1013.25, rh: 45 },
  bme280: { celsius: 22.5, hpa: 1013.25, rh: 45 },
  tmp102: { celsius: 22.5 },
};

export interface BusSensor {
  readonly model: I2cModelName;
  readonly address: number;
  readonly values: Readonly<Record<string, number>>;
}

/**
 * The I²C sensors a project's board must find on its bus, each at the address it answers on. A part at
 * its usual address does not carry one: it comes from its module, as in the generated code. A part that
 * runs as a device is on the bus already.
 */
export const busSensors = (parts: readonly Part[], board: string, module: (id: string) => ModulePack | undefined): readonly BusSensor[] =>
  parts.flatMap((p) => {
    const mod = module(p.module);
    const model = I2C_MODELS.find((m) => m === p.module);
    const address = addressOf(p, mod);
    return p.board === board && model && address !== undefined && !mod?.simulation.run ? [{ model, address, values: STARTING[model] ?? {} }] : [];
  });
