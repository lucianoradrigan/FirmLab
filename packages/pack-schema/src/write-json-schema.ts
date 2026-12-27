// Genera los JSON Schema de los packs (schema/*.schema.json) a partir de los esquemas zod, para
// que un editor valide y autocomplete board.json, chip.json, component.json, module.json, block.json, protocol.json y los modelos de sensor (model.json, meta.json, metricas.json, calibración). `pnpm --filter @firmlab/pack-schema schema`.
import { writeFileSync } from "node:fs";
import * as z from "zod/mini";
import { BlockPackSchema } from "./block.ts";
import { BoardPackSchema } from "./board.ts";
import { ChipContentSchema } from "./chip.ts";
import { CircuitChipsSchema, CircuitSchema } from "./circuit.ts";
import { ComponentPackSchema } from "./component.ts";
import { FaultCasesSchema } from "./fault-cases.ts";
import { BoardKitSchema } from "./kit.ts";
import { LabKitSchema } from "./lab-kit.ts";
import { McuPackSchema } from "./mcu.ts";
import { ModulePackSchema } from "./module.ts";
import { ProtocolPackSchema } from "./protocol.ts";
import { CalibrationSchema, CaptureMetaSchema, ModelMetricsSchema, SensorModelSchema } from "./sensor-model.ts";
import { SensorTimingSchema } from "./sensor-fidelity.ts";
import { CourseTranslationSchema, TheoryMapSchema, UnitTranslationSchema } from "./theory.ts";
import { TutorialStepsSchema } from "./tutorial-steps.ts";
import { VariantsPackSchema } from "./variants.ts";
import { LabFileSchema, RouteCatalogSchema } from "./nivel.ts";

const out = new URL("../schema/", import.meta.url);
for (const [name, schema] of [
  ["board", BoardPackSchema],
  ["chip", ChipContentSchema],
  ["component", ComponentPackSchema],
  ["mcu", McuPackSchema],
  ["module", ModulePackSchema],
  ["board-kit", BoardKitSchema],
  ["theory-map", TheoryMapSchema],
  // Línea P, P8.8: a handbook's Spanish, written by hand (packs/courses/<course>/translations/es).
  ["unit-translation", UnitTranslationSchema],
  ["course-translation", CourseTranslationSchema],
  ["block", BlockPackSchema],
  // Etapa 24.1: a lab's own file and the route catalog, both with the section (nivel).
  ["lab", LabFileSchema],
  ["route-catalog", RouteCatalogSchema],
  ["protocol", ProtocolPackSchema],
  // Etapa 17.2: the sensor models (contract between the IM-V2 bench and the platform, §5).
  ["sensor-model", SensorModelSchema],
  ["capture-meta", CaptureMetaSchema],
  ["model-metrics", ModelMetricsSchema],
  ["calibration", CalibrationSchema],
  // Etapa 18.2: the times a real chip takes (contract v2).
  ["sensor-timing", SensorTimingSchema],
  // Etapa 22: las variantes de framework (packs/firmware/variants.json).
  ["variants", VariantsPackSchema],
  // Línea P, P8.2: the visual tutorials (packs/courses/pcb-v12/kicad/tutorials/<id>/steps.json).
  ["tutorial-steps", TutorialStepsSchema],
  ["fault-cases", FaultCasesSchema],
  // Línea P, P4: circuits as data (packs/circuits).
  ["circuit", CircuitSchema],
  ["circuit-chips", CircuitChipsSchema],
  // Línea P, P6: a lab's kit (packs/lab-kits).
  ["lab-kit", LabKitSchema],
] as const) {
  const json = z.toJSONSchema(schema, { io: "input" });
  writeFileSync(new URL(`${name}.schema.json`, out), `${JSON.stringify(json, null, 2)}\n`);
}
