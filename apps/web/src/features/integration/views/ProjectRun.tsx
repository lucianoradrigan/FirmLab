import { I2C_MODELS, type I2cModelName } from "@firmlab/sim-core/sensors";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Board } from "@/domain/board";
import { generateProject } from "@/domain/codegen/generate";
import { PROJECT_LAB, runnerFiles } from "@/domain/codegen/runner";
import type { ProjectState } from "@/domain/integration";
import { loadSources } from "@/platform/codegen-sources";
import { catalog } from "@/platform/module-registry";
import { useEmulator } from "@/features/emulator/use-emulator";
import { useModuleText } from "../module-text";
import { projectLive } from "./project-live";
import styles from "./Views.module.css";

// Etapa 20.5/20.6: a board of the project runs here, in its emulator, with the project's program:
// the student's code for that board if there is some, else the generated one (Etapa 20.4). Its
// pins and I²C transactions go to the project's live state, which the schematic and the 3D view
// draw. The Pi runs in Pyodide; the Uno (avr8js) and the NUCLEO (Renode) are built by the runner
// first. The ESP32 boards' programs need ESP-IDF, which the course server does not build yet: their
// activity comes from the network simulation of the IoT section.

const STARTING: Readonly<Record<string, Record<string, number>>> = {
  bme688: { celsius: 22.5, hpa: 1013.25, rh: 45 },
  bme280: { celsius: 22.5, hpa: 1013.25, rh: 45 },
  tmp102: { celsius: 22.5 },
};

export const runsHere = (board: Board | undefined): boolean =>
  !!board && (board.toolchains.includes("raspberry-pi-os") || board.id === "arduino-uno-r3" || board.id === "nucleo-g474re");

function BoardRun(props: { readonly name: string; readonly state: ProjectState; readonly board: Board }) {
  const { t } = useTranslation("integration");
  const moduleText = useModuleText();
  const { board, state } = props;
  const python = board.toolchains.includes("raspberry-pi-os");
  const [error, setError] = useState<string | null>(null);
  const emulator = useEmulator(board.id, (adapter) => {
    projectLive.clear(board.id);
    for (const part of (state.parts ?? []).filter((p) => p.board === board.id && p.address !== undefined)) {
      const model = (I2C_MODELS as readonly string[]).includes(part.module) ? (part.module as I2cModelName) : null;
      if (model && part.address !== undefined) adapter.setI2c(model, part.address, STARTING[model] ?? {});
    }
    adapter.onPin(() => projectLive.setPins(board.id, new Map(adapter.pins())));
    adapter.onI2cLog(({ entries }) => {
      const last = entries[entries.length - 1];
      if (last) projectLive.i2cEntry(board.id, last);
    });
  });
  useEffect(() => () => projectLive.clear(board.id), [board.id]);
  const phase = emulator.phase.kind;
  const running = phase === "running" || phase === "starting" || phase === "building";

  const start = async () => {
    setError(null);
    const sources = await loadSources();
    const result = generateProject(state, catalog, sources, { name: props.name, moduleText: (m) => moduleText.name(m.id) });
    if (!result.ok) {
      setError(t("run.blocked"));
      return;
    }
    const gen = result.boards.find((b) => b.board === board.id);
    if (!gen) return;
    const own = state.code?.[board.id]?.trim();
    if (python) {
      const files = Object.fromEntries(Object.entries(gen.files).filter(([f]) => f.endsWith(".py")));
      void emulator.run("project", own ? { ...files, "main.py": own } : files);
      return;
    }
    const files = runnerFiles(gen);
    if (!files) return;
    const main = board.id === "arduino-uno-r3" ? "main.cpp" : "project.c";
    void emulator.run(PROJECT_LAB, own ? { ...files, [main]: own } : files);
  };

  return (
    <li className={styles.run}>
      <span>{board.display.short}</span>
      <button type="button" onClick={() => (running ? emulator.stop() : void start())}>
        {running ? t("run.stop") : t("run.start")}
      </button>
      <span role="status" className={styles.muted}>
        {error ?? t(`run.phase.${phase}`, { defaultValue: phase })}
        {phase === "build-failed" ? ` · ${t("run.buildFailed")}` : ""}
      </span>
    </li>
  );
}

export function ProjectRun(props: { readonly name: string; readonly state: ProjectState; readonly boards: readonly Board[] }) {
  const { t } = useTranslation("integration");
  const here = props.boards.filter(runsHere);
  const elsewhere = props.boards.filter((b) => !runsHere(b));
  return (
    <div className={styles.runPanel}>
      <ul className={styles.runs}>
        {here.map((b) => (
          <BoardRun key={b.id} name={props.name} state={props.state} board={b} />
        ))}
      </ul>
      {elsewhere.length ? <p className={styles.muted}>{t("run.elsewhere", { boards: elsewhere.map((b) => b.display.short).join(", ") })}</p> : null}
    </div>
  );
}
