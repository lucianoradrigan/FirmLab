import { useTranslation } from "react-i18next";
import { BOARD_ENGINE } from "@/domain/emulator/pins";
import styles from "./emulator.module.css";
import type { EmulatorPhase } from "./use-emulator";

/** Reasons the runner (apps/runner) and this guide name; anything else is shown as it came. */
const KNOWN_REASONS = [
  "stopped",
  "busy",
  "build_busy",
  "time_limit",
  "emulator_exited",
  "unreachable",
  "not_found",
  "bad_file_name",
  "file_too_large",
  "too_large",
  "unknown_lab",
  "program_ended",
] as const;
type KnownReason = (typeof KNOWN_REASONS)[number];
const isKnown = (reason: string): reason is KnownReason => (KNOWN_REASONS as readonly string[]).includes(reason);

/** One live line that says where the compile-and-run is, and why it stopped. */
export function PhaseLine({
  phase,
  python = false,
  wasm = false,
}: {
  readonly phase: EmulatorPhase;
  readonly python?: boolean;
  /** An ESP32 sensor lab run as WebAssembly in this browser (Etapa 17.5). */
  readonly wasm?: boolean;
}) {
  const { t } = useTranslation("emulator");
  const reason = (r: string) => (isKnown(r) ? t(`reasons.${r}`) : t("reasons.other", { reason: r }));

  let text: string;
  switch (phase.kind) {
    case "idle":
      text = t(python ? "phase.idlePython" : wasm ? "phase.idleWasm" : "phase.idle");
      break;
    case "building":
      text = t("phase.building");
      break;
    case "build-failed": {
      const errors = phase.build.diagnostics.filter((d) => d.severity === "error").length;
      text = phase.build.timedOut
        ? t("phase.timedOut")
        : errors > 0
          ? t("phase.buildFailed", { count: errors })
          : t("phase.buildFailedNoLines");
      break;
    }
    case "starting":
      text = python
        ? t("phase.startingPython")
        : wasm && phase.build.id === ""
          ? t("phase.startingWasm")
          : t("phase.starting", { seconds: (phase.build.ms / 1000).toFixed(1) });
      break;
    case "running":
      text = t("phase.running", { engine: wasm ? "WebAssembly" : (BOARD_ENGINE[phase.build.board] ?? phase.build.board) });
      break;
    case "stopped":
      text = `${t("phase.stopped")} ${reason(phase.reason)}`;
      break;
    case "failed":
      text = `${t("phase.failed")} ${reason(phase.reason)}`;
      break;
  }
  return (
    <p className={styles.phase} role="status" aria-live="polite" data-phase={phase.kind}>
      {text}
    </p>
  );
}
