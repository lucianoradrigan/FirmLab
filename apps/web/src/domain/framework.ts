// Etapa 22: un lab, varios frameworks. Qué frameworks puede elegir una lección en una placa, cuál
// es el suyo y cuál se muestra. Puro: sin React ni almacenamiento.
import {
  type Framework,
  FRAMEWORKS,
  type LabVariant,
  nativeFramework,
  usable,
  type VariantsPack,
  type VariantTopic,
} from "@firmlab/pack-schema/variants";
import { type Board, runsLinux } from "./board";
import type { TrackId } from "./lesson";

export type { Framework, LabVariant };

/** Las pistas de esp-labs: sus lecciones están escritas en Arduino-ESP32, no en ESP-IDF. */
const ESP_LABS_TRACKS: ReadonlySet<string> = new Set(["intro", "display", "wifi", "rfid", "ble", "sound", "power"]);

/** Los labs que compila el runner como variante de framework (familia framework-labs). */
export const isRunnerVariant = (lab: string | undefined): boolean => lab !== undefined && /^(ESPA|STA)-\d+$/.test(lab);

export interface FrameworkChoice {
  readonly framework: Framework;
  /** La variante que se muestra para ese framework; la de la propia lección si es la suya. */
  readonly variant: LabVariant;
  /** El framework en que está escrita la lección. */
  readonly native: boolean;
}

export function topicOf(pack: VariantsPack, lessonId: string): VariantTopic | undefined {
  return pack.topics.find((t) => t.lessons.includes(lessonId));
}

/** El framework en que está escrita una lección en esa placa. */
export function lessonFramework(topic: VariantTopic | undefined, lessonId: string, track: TrackId, board: Board): Framework | null {
  const own = topic?.variants.find((v) => v.board === board.id && v.lab === lessonId);
  if (own) return own.framework;
  if (board.mcu === "esp32s3" && ESP_LABS_TRACKS.has(track)) return "esp32-arduino";
  return nativeFramework(board.mcu, runsLinux(board));
}

/**
 * Las opciones del selector: un framework por fila de la matriz que exista en esta placa, en el
 * orden de la matriz. Menos de dos = no hay selector (la lección se ve como siempre).
 */
export function frameworkChoices(pack: VariantsPack, lessonId: string, track: TrackId, board: Board): FrameworkChoice[] {
  const topic = topicOf(pack, lessonId);
  if (!topic) return [];
  const native = lessonFramework(topic, lessonId, track, board);
  const out: FrameworkChoice[] = [];
  for (const framework of FRAMEWORKS) {
    const here = topic.variants.filter((v) => v.board === board.id && v.framework === framework && usable(v));
    if (framework === native) {
      // La lección misma, aunque la matriz no la liste (p. ej. "02", que comparte fila con "01").
      const own = here.find((v) => v.lab === lessonId) ?? {
        framework,
        toolchain: here[0]?.toolchain ?? "firmlab/build-worker:dev",
        board: board.id,
        lab: lessonId,
        files: [],
        status: "ok" as const,
        emulation: "none" as const,
      };
      out.push({ framework, variant: own, native: true });
      continue;
    }
    // Otro framework: primero la variante que compila el runner (se puede probar aquí mismo).
    const variant = here.find((v) => isRunnerVariant(v.lab)) ?? here[0];
    if (variant) out.push({ framework, variant, native: false });
  }
  return out.length >= 2 ? out : [];
}

/** La opción que se ve: la guardada para esta placa si existe aquí, si no la de la lección. */
export function chosen(choices: readonly FrameworkChoice[], saved: Framework | undefined): FrameworkChoice | undefined {
  return choices.find((c) => c.framework === saved) ?? choices.find((c) => c.native);
}
